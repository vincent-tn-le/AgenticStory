/*
 * Mode A HTTP JSON-RPC control-plane for Cosmic.
 * Starts after "Cosmic is now online".
 * Default bind: 127.0.0.1:8765 (localhost-only). In Docker: 0.0.0.0:8765 so the host can reach it.
 * Override with agent.modea.host / AGENT_MODE_A_HOST (or .bind / AGENT_MODE_A_BIND).
 */
package agent.modea;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.Executors;

public final class AgentControlPlane {
    private static final Logger log = LoggerFactory.getLogger(AgentControlPlane.class);
    private static volatile HttpServer server;
    private static volatile int boundPort = 8765;

    private AgentControlPlane() {
    }

    public static int port() {
        return boundPort;
    }

    public static synchronized void start() {
        if (server != null) {
            return;
        }

        int port = 8765;
        String portProp = System.getProperty("agent.modea.port", System.getenv("AGENT_MODE_A_PORT"));
        if (portProp != null && !portProp.isBlank()) {
            port = Integer.parseInt(portProp.trim());
        }
        String host = resolveBindHost();
        boolean enabled = !"false".equalsIgnoreCase(
                System.getProperty("agent.modea.enabled", System.getenv().getOrDefault("AGENT_MODE_A_ENABLED", "true"))
        );
        if (!enabled) {
            log.info("Mode A agent control-plane disabled via agent.modea.enabled");
            return;
        }

        try {
            HttpServer http = HttpServer.create(new InetSocketAddress(host, port), 0);
            http.createContext("/health", AgentControlPlane::handleHealth);
            http.createContext("/rpc", AgentControlPlane::handleRpc);
            http.setExecutor(Executors.newCachedThreadPool(r -> {
                Thread t = new Thread(r, "mode-a-agent");
                t.setDaemon(true);
                return t;
            }));
            http.start();
            server = http;
            boundPort = port;
            log.info("Mode A agent control-plane listening on http://{}:{}/rpc (JSON-RPC 2.0)", host, port);
        } catch (IOException e) {
            log.error("Failed to bind Mode A agent control-plane on {}:{}", host, port, e);
            throw new IllegalStateException(e);
        }
    }

    /**
     * Explicit override wins. Otherwise: 0.0.0.0 inside Docker (so published ports work),
     * 127.0.0.1 elsewhere (do not expose the control-plane on the LAN by accident).
     */
    static String resolveBindHost() {
        String explicit = firstNonBlank(
                System.getProperty("agent.modea.bind"),
                System.getProperty("agent.modea.host"),
                System.getenv("AGENT_MODE_A_BIND"),
                System.getenv("AGENT_MODE_A_HOST")
        );
        if (explicit != null) {
            return explicit.trim();
        }
        return runningInDocker() ? "0.0.0.0" : "127.0.0.1";
    }

    static boolean runningInDocker() {
        if (Files.exists(Path.of("/.dockerenv"))) {
            return true;
        }
        // Compose / k8s often set this; treat as a Docker-ish runtime.
        String inContainer = System.getenv("AGENT_MODE_A_IN_CONTAINER");
        if (inContainer != null && !"false".equalsIgnoreCase(inContainer.trim())) {
            return true;
        }
        try {
            String cgroup = Files.readString(Path.of("/proc/1/cgroup"));
            return cgroup.contains("docker") || cgroup.contains("containerd") || cgroup.contains("/kubepods");
        } catch (IOException ignored) {
            return false;
        }
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return null;
        }
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v;
            }
        }
        return null;
    }

    public static synchronized void stop() {
        if (server != null) {
            server.stop(0);
            server = null;
        }
    }

    private static void handleHealth(HttpExchange ex) throws IOException {
        if (!"GET".equalsIgnoreCase(ex.getRequestMethod())) {
            write(ex, 405, "text/plain", "method not allowed");
            return;
        }
        String body = AgentJson.obj(AgentJson.mapOf(
                "ok", true,
                "service", "mode-a",
                "port", boundPort
        ));
        write(ex, 200, "application/json", body);
    }

    private static void handleRpc(HttpExchange ex) throws IOException {
        cors(ex);
        if ("OPTIONS".equalsIgnoreCase(ex.getRequestMethod())) {
            write(ex, 204, "text/plain", "");
            return;
        }
        if (!"POST".equalsIgnoreCase(ex.getRequestMethod())) {
            write(ex, 405, "application/json",
                    AgentJson.obj(AgentJson.mapOf("jsonrpc", "2.0", "error",
                            AgentJson.mapOf("code", -32600, "message", "POST required"), "id", null)));
            return;
        }

        String raw = readBody(ex);
        Object id = null;
        try {
            Map<String, Object> req = AgentJson.parseObject(raw);
            id = req.get("id");
            String method = String.valueOf(req.get("method"));
            @SuppressWarnings("unchecked")
            Map<String, Object> params = req.get("params") instanceof Map<?, ?> m
                    ? (Map<String, Object>) m
                    : Map.of();

            Object result = dispatch(method, params);
            String resp = AgentJson.obj(AgentJson.mapOf(
                    "jsonrpc", "2.0",
                    "id", id,
                    "result", result
            ));
            write(ex, 200, "application/json", resp);
        } catch (RpcException rpc) {
            String resp = AgentJson.obj(AgentJson.mapOf(
                    "jsonrpc", "2.0",
                    "id", id,
                    "error", AgentJson.mapOf("code", rpc.code, "message", rpc.getMessage())
            ));
            write(ex, 200, "application/json", resp);
        } catch (Exception e) {
            log.warn("Mode A RPC error", e);
            String resp = AgentJson.obj(AgentJson.mapOf(
                    "jsonrpc", "2.0",
                    "id", id,
                    "error", AgentJson.mapOf("code", -32603, "message", e.getMessage() != null ? e.getMessage() : "internal error")
            ));
            write(ex, 200, "application/json", resp);
        }
    }

    private static Object dispatch(String method, Map<String, Object> params) {
        return switch (method) {
            case "ping" -> AgentJson.mapOf("pong", true, "service", "mode-a");
            case "session.list" -> AgentJson.mapOf("characters", AgentSession.listOnlineCharacters());
            case "session.demo" -> {
                AgentSession s = AgentSession.createDemo();
                yield AgentJson.mapOf("token", s.token, "mode", "demo", "character", "DemoAgent");
            }
            case "session.attach" -> {
                String name = str(params.get("characterName"));
                if (name == null) {
                    name = str(params.get("name"));
                }
                var chr = AgentSession.findOnlineByName(name);
                if (chr == null) {
                    throw new RpcException(-32001, "character not online: " + name
                            + " (log in with Cosmic-client, or use session.demo)");
                }
                AgentSession s = AgentSession.createAttached(chr);
                yield AgentJson.mapOf(
                        "token", s.token,
                        "mode", "live",
                        "character", chr.getName(),
                        "id", chr.getId(),
                        "mapId", chr.getMapId()
                );
            }
            case "session.detach" -> {
                AgentSession s = requireSession(params);
                s.detach();
                yield AgentJson.mapOf("ok", true);
            }
            case "state.get", "getState" -> requireSession(params).snapshot();
            case "action.move", "move" -> requireSession(params).move(intVal(params.get("x"), 0), intVal(params.get("y"), 0));
            case "action.attack", "attack" -> requireSession(params).attack(intOrNull(params.get("objectId")), intOrNull(params.get("damage")));
            case "action.loot", "loot" -> requireSession(params).loot(intOrNull(params.get("objectId")));
            case "action.inventory", "inventory" -> requireSession(params).inventory();
            case "login.helpers" -> AgentSession.loginHelpers();
            default -> throw new RpcException(-32601, "method not found: " + method);
        };
    }

    private static AgentSession requireSession(Map<String, Object> params) {
        String token = str(params.get("token"));
        AgentSession s = AgentSession.get(token);
        if (s == null) {
            throw new RpcException(-32002, "invalid or missing session token (call session.attach or session.demo first)");
        }
        return s;
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static int intVal(Object o, int def) {
        if (o instanceof Number n) {
            return n.intValue();
        }
        if (o == null) {
            return def;
        }
        return Integer.parseInt(String.valueOf(o));
    }

    private static Integer intOrNull(Object o) {
        if (o == null) {
            return null;
        }
        if (o instanceof Number n) {
            return n.intValue();
        }
        return Integer.parseInt(String.valueOf(o));
    }

    private static String readBody(HttpExchange ex) throws IOException {
        try (InputStream in = ex.getRequestBody()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static void cors(HttpExchange ex) {
        Headers h = ex.getResponseHeaders();
        h.set("Access-Control-Allow-Origin", "*");
        h.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Content-Type");
    }

    private static void write(HttpExchange ex, int code, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        Headers h = ex.getResponseHeaders();
        h.set("Content-Type", type + "; charset=utf-8");
        ex.sendResponseHeaders(code, bytes.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(bytes);
        }
    }

    private static final class RpcException extends RuntimeException {
        final int code;

        RpcException(int code, String message) {
            super(message);
            this.code = code;
        }
    }
}

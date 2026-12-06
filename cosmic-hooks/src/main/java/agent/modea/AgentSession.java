/*
 * Mode A agent session — attaches to an online Character or holds a demo world.
 *
 * Live combat prefers Cosmic's normal opcode path (close-range / ranged attack
 * packets + damageMonster) so the Cosmic-client shows face + swing, not silent
 * vac / kill-all. Move syncs the attached client's sprite via same-map SET_FIELD.
 */
package agent.modea;

import client.Character;
import client.inventory.Inventory;
import client.inventory.InventoryType;
import client.inventory.Item;
import client.inventory.WeaponType;
import constants.inventory.ItemConstants;
import net.packet.Packet;
import net.server.Server;
import net.server.channel.Channel;
import net.server.channel.handlers.AbstractDealDamageHandler.AttackTarget;
import net.server.world.World;
import server.ItemInformationProvider;
import server.life.Monster;
import server.life.NPC;
import server.maps.AbstractAnimatedMapObject;
import server.maps.MapItem;
import server.maps.MapObject;
import server.maps.MapleMap;
import server.maps.Portal;
import tools.PacketCreator;

import java.awt.Point;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

final class AgentSession {
    private static final ConcurrentHashMap<String, AgentSession> BY_TOKEN = new ConcurrentHashMap<>();

    final String token;
    volatile Character character; // null => demo mode
    private final DemoWorld demo;

    private AgentSession(String token, Character character, DemoWorld demo) {
        this.token = token;
        this.character = character;
        this.demo = demo;
    }

    static AgentSession createAttached(Character chr) {
        String token = UUID.randomUUID().toString();
        AgentSession s = new AgentSession(token, chr, null);
        BY_TOKEN.put(token, s);
        return s;
    }

    static AgentSession createDemo() {
        String token = UUID.randomUUID().toString();
        AgentSession s = new AgentSession(token, null, new DemoWorld());
        BY_TOKEN.put(token, s);
        return s;
    }

    static AgentSession get(String token) {
        if (token == null || token.isBlank()) {
            return null;
        }
        return BY_TOKEN.get(token);
    }

    void detach() {
        BY_TOKEN.remove(token);
        character = null;
    }

    boolean isDemo() {
        return character == null;
    }

    Map<String, Object> snapshot() {
        if (character != null) {
            return snapshotCharacter(character);
        }
        return demo.snapshot();
    }

    Map<String, Object> move(int x, int y) {
        if (character != null) {
            Point from = character.getPosition();
            Point pos = new Point(x, y);
            faceToward(character, pos);
            MapleMap map = character.getMap();
            map.movePlayer(character, pos);
            character.setPosition(pos);
            // Sync the attached Cosmic-client sprite (local player is client-authoritative
            // for walk keys; SET_FIELD same-map warp is the Mode A visible-move path).
            character.sendPacket(PacketCreator.getWarpToMap(map, 0x80, pos, character));
            // Tell other players on the map the char relocated.
            map.broadcastMessage(
                    character,
                    PacketCreator.movePlayer(
                            character.getId(),
                            character.getIdleMovement(),
                            AbstractAnimatedMapObject.IDLE_MOVEMENT_PACKET_LENGTH
                    ),
                    false
            );
            return AgentJson.mapOf(
                    "ok", true,
                    "x", x,
                    "y", y,
                    "fromX", from.x,
                    "fromY", from.y,
                    "stance", character.getStance(),
                    "mode", "live",
                    "visible", true
            );
        }
        return demo.move(x, y);
    }

    Map<String, Object> attack(Integer objectId, Integer damage) {
        if (character != null) {
            MapleMap map = character.getMap();
            Monster target = resolveMonster(map, objectId);
            if (target == null) {
                return AgentJson.mapOf("ok", false, "error", "no_monster");
            }
            if (!target.isAlive()) {
                return AgentJson.mapOf("ok", false, "error", "monster_dead", "objectId", target.getObjectId());
            }

            faceToward(character, target.getPosition());
            int stance = character.getStance();
            boolean ranged = isRangedWeapon(character);
            int dmg = damage != null ? damage : rollBasicAttackDamage(character);
            if (dmg < 1) {
                dmg = 1;
            }

            int projectile = 0;
            if (ranged) {
                projectile = findProjectileId(character);
                // Still show the swing even without ammo; damage still applies for Admin farm.
            }

            Map<Integer, AttackTarget> targets = new LinkedHashMap<>();
            targets.put(target.getObjectId(), new AttackTarget((short) 0, Collections.singletonList(dmg)));
            // 0x11 = 1 mob hit, 1 damage line — matches Ctrl / basic-attack body Cosmic expects.
            final int numAttackedAndDamage = 0x11;
            final int skill = 0; // basic attack (no skill key) — Ctrl path
            final int skillLevel = 0;
            final int speed = 4;
            final int direction = 0;
            final int display = 0;

            Packet atkPacket = ranged
                    ? PacketCreator.rangedAttack(
                            character, skill, skillLevel, stance, numAttackedAndDamage,
                            projectile, targets, speed, direction, display)
                    : PacketCreator.closeRangeAttack(
                            character, skill, skillLevel, stance, numAttackedAndDamage,
                            targets, speed, direction, display);

            // repeatToSource=true so the attached client plays the swing (normal handlers
            // omit the attacker because the local client already animated from keypress).
            map.broadcastMessage(character, atkPacket, true);

            int before = target.getHp();
            map.damageMonster(character, target, dmg);
            return AgentJson.mapOf(
                    "ok", true,
                    "objectId", target.getObjectId(),
                    "mobId", target.getId(),
                    "damage", dmg,
                    "hpBefore", before,
                    "hpAfter", target.getHp(),
                    "ranged", ranged,
                    "skill", skill,
                    "stance", stance,
                    "mode", "live",
                    "visible", true
            );
        }
        int dmg = damage == null ? 5 : damage;
        return demo.attack(objectId, dmg);
    }

    Map<String, Object> loot(Integer objectId) {
        if (character != null) {
            MapleMap map = character.getMap();
            MapObject ob = null;
            if (objectId != null) {
                ob = map.getMapObject(objectId);
            } else {
                ob = nearestLootableDrop(character);
            }
            if (!(ob instanceof MapItem mapItem)) {
                return AgentJson.mapOf("ok", false, "error", "no_drop");
            }
            if (mapItem.isPickedUp()) {
                return AgentJson.mapOf("ok", false, "error", "already_picked", "objectId", mapItem.getObjectId());
            }
            if (!mapItem.canBePickedBy(character)) {
                return AgentJson.mapOf("ok", false, "error", "not_available", "objectId", mapItem.getObjectId());
            }
            Point charPos = character.getPosition();
            Point dropPos = mapItem.getPosition();
            // Tighter than ItemPickupHandler's anti-cheat window so loot never looks like vac.
            if (Math.abs(charPos.x - dropPos.x) > 100 || Math.abs(charPos.y - dropPos.y) > 80) {
                return AgentJson.mapOf(
                        "ok", false,
                        "error", "too_far",
                        "objectId", mapItem.getObjectId(),
                        "dx", Math.abs(charPos.x - dropPos.x),
                        "dy", Math.abs(charPos.y - dropPos.y)
                );
            }
            if (System.currentTimeMillis() - mapItem.getDropTime() < 400) {
                return AgentJson.mapOf("ok", false, "error", "too_soon", "objectId", mapItem.getObjectId());
            }
            int oid = mapItem.getObjectId();
            character.pickupItem(mapItem);
            if (mapItem.isPickedUp()) {
                return AgentJson.mapOf("ok", true, "objectId", oid, "mode", "live");
            }
            // pickupItem can no-op (full bag, quest gate, etc.) without throwing.
            return AgentJson.mapOf("ok", false, "error", "loot_failed", "objectId", oid);
        }
        return demo.loot(objectId);
    }

    Map<String, Object> inventory() {
        if (character != null) {
            return AgentJson.mapOf("tabs", inventoryTabs(character), "mode", "live");
        }
        return demo.inventory();
    }

    static List<Map<String, Object>> listOnlineCharacters() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (World world : Server.getInstance().getWorlds()) {
            for (Character chr : world.getPlayerStorage().getAllCharacters()) {
                out.add(AgentJson.mapOf(
                        "id", chr.getId(),
                        "name", chr.getName(),
                        "world", chr.getWorld(),
                        "channel", chr.getClient() != null ? chr.getClient().getChannel() : -1,
                        "mapId", chr.getMapId(),
                        "level", chr.getLevel()
                ));
            }
        }
        return out;
    }

    static Character findOnlineByName(String name) {
        if (name == null || name.isBlank()) {
            return null;
        }
        for (World world : Server.getInstance().getWorlds()) {
            Character chr = world.getPlayerStorage().getCharacterByName(name);
            if (chr != null) {
                return chr;
            }
        }
        // also scan channels in case world storage lags
        for (Channel ch : Server.getInstance().getAllChannels()) {
            Character chr = ch.getPlayerStorage().getCharacterByName(name);
            if (chr != null) {
                return chr;
            }
        }
        return null;
    }

    static Map<String, Object> loginHelpers() {
        return AgentJson.mapOf(
                "defaultGm", AgentJson.mapOf(
                        "username", "admin",
                        "password", "admin",
                        "pin", "0000",
                        "pic", "000000"
                ),
                "notes", List.of(
                        "Mode A attaches to an already-online in-game character (Cosmic-client on Windows).",
                        "Or call session.demo for a headless protocol smoke without a Maple client.",
                        "AUTOMATIC_REGISTER in config.yaml creates accounts on first login attempt.",
                        "Full packet login from the SDK is intentionally out of scope for Mode A."
                ),
                "agentPort", AgentControlPlane.port(),
                "maplePorts", AgentJson.mapOf("login", 8484, "channels", "7575+")
        );
    }

    private static Map<String, Object> snapshotCharacter(Character chr) {
        MapleMap map = chr.getMap();
        Point pos = chr.getPosition();
        Integer foothold = null;
        try {
            var fh = map.getFootholds().findBelow(pos);
            if (fh != null) {
                foothold = fh.getId();
            }
        } catch (Exception ignored) {
        }

        List<Map<String, Object>> mobs = new ArrayList<>();
        for (MapObject mo : map.getMonsters()) {
            if (mo instanceof Monster m) {
                Point mp = m.getPosition();
                mobs.add(AgentJson.mapOf(
                        "objectId", m.getObjectId(),
                        "id", m.getId(),
                        "name", m.getName(),
                        "hp", m.getHp(),
                        "maxHp", m.getMaxHp(),
                        "x", mp.x,
                        "y", mp.y,
                        "alive", m.isAlive()
                ));
            }
        }

        List<Map<String, Object>> npcs = new ArrayList<>();
        for (MapObject mo : map.getMapObjectsInRange(new Point(0, 0), Double.POSITIVE_INFINITY,
                List.of(server.maps.MapObjectType.NPC))) {
            if (mo instanceof NPC n) {
                Point np = n.getPosition();
                npcs.add(AgentJson.mapOf(
                        "objectId", n.getObjectId(),
                        "id", n.getId(),
                        "name", n.getName(),
                        "x", np.x,
                        "y", np.y
                ));
            }
        }

        List<Map<String, Object>> drops = new ArrayList<>();
        for (MapObject mo : map.getItems()) {
            if (mo instanceof MapItem mi) {
                Point dp = mi.getPosition();
                Item item = mi.getItem();
                drops.add(AgentJson.mapOf(
                        "objectId", mi.getObjectId(),
                        "meso", mi.getMeso(),
                        "itemId", item != null ? item.getItemId() : 0,
                        "quantity", item != null ? item.getQuantity() : 0,
                        "x", dp.x,
                        "y", dp.y
                ));
            }
        }

        // MapleMap.getPortals() is commented out upstream — probe by id.
        List<Map<String, Object>> portals = new ArrayList<>();
        for (int i = 0; i < 64; i++) {
            Portal p = map.getPortal(i);
            if (p == null) {
                continue;
            }
            Point pp = p.getPosition();
            portals.add(AgentJson.mapOf(
                    "id", p.getId(),
                    "name", p.getName(),
                    "targetMap", p.getTargetMapId(),
                    "x", pp != null ? pp.x : 0,
                    "y", pp != null ? pp.y : 0
            ));
        }

        return AgentJson.mapOf(
                "mode", "live",
                "player", AgentJson.mapOf(
                        "id", chr.getId(),
                        "name", chr.getName(),
                        "mapId", chr.getMapId(),
                        "x", pos.x,
                        "y", pos.y,
                        "foothold", foothold,
                        "hp", chr.getHp(),
                        "mp", chr.getMp(),
                        "maxHp", chr.getMaxHp(),
                        "maxMp", chr.getMaxMp(),
                        "job", chr.getJob() != null ? chr.getJob().getId() : 0,
                        "level", chr.getLevel(),
                        "exp", chr.getExp(),
                        "mesos", chr.getMeso()
                ),
                "inventory", inventoryTabs(chr),
                "mobs", mobs,
                "npcs", npcs,
                "drops", drops,
                "portals", portals
        );
    }

    private static Map<String, Object> inventoryTabs(Character chr) {
        Map<String, Object> tabs = new LinkedHashMap<>();
        for (InventoryType type : new InventoryType[]{
                InventoryType.EQUIP, InventoryType.USE, InventoryType.SETUP,
                InventoryType.ETC, InventoryType.CASH, InventoryType.EQUIPPED
        }) {
            Inventory inv = chr.getInventory(type);
            List<Map<String, Object>> items = new ArrayList<>();
            if (inv != null) {
                for (Item item : inv.list()) {
                    if (item == null) {
                        continue;
                    }
                    items.add(AgentJson.mapOf(
                            "slot", (int) item.getPosition(),
                            "itemId", item.getItemId(),
                            "quantity", (int) item.getQuantity()
                    ));
                }
            }
            tabs.put(type.name().toLowerCase(), items);
        }
        return tabs;
    }

    private static Monster resolveMonster(MapleMap map, Integer objectId) {
        if (objectId != null) {
            MapObject mo = map.getMapObject(objectId);
            if (mo instanceof Monster m) {
                return m;
            }
            return null;
        }
        for (MapObject mo : map.getMonsters()) {
            if (mo instanceof Monster m && m.isAlive()) {
                return m;
            }
        }
        return null;
    }

    private static MapObject nearestLootableDrop(Character chr) {
        MapleMap map = chr.getMap();
        Point pos = chr.getPosition();
        MapObject best = null;
        double bestD = Double.POSITIVE_INFINITY;
        for (MapObject mo : map.getItems()) {
            if (!(mo instanceof MapItem mi) || mi.isPickedUp() || !mi.canBePickedBy(chr)) {
                continue;
            }
            Point dp = mi.getPosition();
            double d = pos.distanceSq(dp);
            if (d < bestD) {
                bestD = d;
                best = mo;
            }
        }
        return best;
    }

    /** Odd stance = face left, even = face right (Cosmic AnimatedMapObject). */
    private static void faceToward(Character chr, Point target) {
        Point pos = chr.getPosition();
        boolean faceLeft = target.x < pos.x;
        int stance = faceLeft ? 5 : 4;
        chr.setStance(stance);
    }

    private static boolean isRangedWeapon(Character chr) {
        Item weapon = chr.getInventory(InventoryType.EQUIPPED).getItem((short) -11);
        if (weapon == null) {
            return false;
        }
        WeaponType type = ItemInformationProvider.getInstance().getWeaponType(weapon.getItemId());
        return type == WeaponType.BOW
                || type == WeaponType.CROSSBOW
                || type == WeaponType.CLAW
                || type == WeaponType.GUN;
    }

    private static int findProjectileId(Character chr) {
        Item weapon = chr.getInventory(InventoryType.EQUIPPED).getItem((short) -11);
        if (weapon == null) {
            return 0;
        }
        WeaponType type = ItemInformationProvider.getInstance().getWeaponType(weapon.getItemId());
        Inventory use = chr.getInventory(InventoryType.USE);
        if (use == null) {
            return 0;
        }
        for (short i = 1; i <= use.getSlotLimit(); i++) {
            Item item = use.getItem(i);
            if (item == null || item.getQuantity() < 1) {
                continue;
            }
            int id = item.getItemId();
            if (type == WeaponType.BOW && ItemConstants.isArrowForBow(id)) {
                return id;
            }
            if (type == WeaponType.CROSSBOW && ItemConstants.isArrowForCrossBow(id)) {
                return id;
            }
            if (type == WeaponType.CLAW && ItemConstants.isThrowingStar(id)) {
                return id;
            }
            if (type == WeaponType.GUN && ItemConstants.isBullet(id)) {
                return id;
            }
        }
        return 0;
    }

    /**
     * Ctrl / basic-attack damage from character WATK — not a silent one-shot.
     * Explicit {@code damage} RPC param still overrides (tests / GM).
     */
    private static int rollBasicAttackDamage(Character chr) {
        int max = Math.max(1, chr.calculateMaxBaseDamage(Math.max(1, chr.getTotalWatk())));
        // 55%–100% of max base, same ballpark as client basic swings.
        double factor = 0.55 + (Math.random() * 0.45);
        return Math.max(1, (int) Math.floor(max * factor));
    }

    /** Headless demo world for protocol smoke without Cosmic-client. */
    private static final class DemoWorld {
        private int x = 100;
        private int y = -100;
        private int hp = 500;
        private int mp = 200;
        private int mesos = 1000;
        private final AtomicInteger nextOid = new AtomicInteger(1000);
        private final List<DemoMob> mobs = new ArrayList<>();
        private final List<DemoDrop> drops = new ArrayList<>();
        private final List<Map<String, Object>> bag = new ArrayList<>();

        DemoWorld() {
            mobs.add(new DemoMob(nextOid.getAndIncrement(), 100100, "Snail", 8, 8, 150, -100));
            mobs.add(new DemoMob(nextOid.getAndIncrement(), 100101, "Blue Snail", 15, 15, 220, -100));
            bag.add(AgentJson.mapOf("slot", 1, "itemId", 2000000, "quantity", 10));
        }

        Map<String, Object> snapshot() {
            List<Map<String, Object>> mobJson = new ArrayList<>();
            for (DemoMob m : mobs) {
                if (!m.alive) {
                    continue;
                }
                mobJson.add(AgentJson.mapOf(
                        "objectId", m.objectId,
                        "id", m.id,
                        "name", m.name,
                        "hp", m.hp,
                        "maxHp", m.maxHp,
                        "x", m.x,
                        "y", m.y,
                        "alive", true
                ));
            }
            List<Map<String, Object>> dropJson = new ArrayList<>();
            for (DemoDrop d : drops) {
                dropJson.add(AgentJson.mapOf(
                        "objectId", d.objectId,
                        "meso", d.meso,
                        "itemId", d.itemId,
                        "quantity", d.quantity,
                        "x", d.x,
                        "y", d.y
                ));
            }
            return AgentJson.mapOf(
                    "mode", "demo",
                    "player", AgentJson.mapOf(
                            "id", 1,
                            "name", "DemoAgent",
                            "mapId", 100000000,
                            "x", x,
                            "y", y,
                            "foothold", 1,
                            "hp", hp,
                            "mp", mp,
                            "maxHp", 500,
                            "maxMp", 200,
                            "job", 0,
                            "level", 10,
                            "exp", 0,
                            "mesos", mesos
                    ),
                    "inventory", AgentJson.mapOf("use", new ArrayList<>(bag), "equip", List.of(),
                            "setup", List.of(), "etc", List.of(), "cash", List.of(), "equipped", List.of()),
                    "mobs", mobJson,
                    "npcs", List.of(AgentJson.mapOf(
                            "objectId", 9, "id", 1010100, "name", "Demo NPC", "x", 300, "y", -100
                    )),
                    "drops", dropJson,
                    "portals", List.of(AgentJson.mapOf(
                            "id", 0, "name", "sp", "targetMap", 100000000, "x", 0, "y", -100
                    ))
            );
        }

        Map<String, Object> move(int nx, int ny) {
            this.x = nx;
            this.y = ny;
            return AgentJson.mapOf("ok", true, "x", x, "y", y, "mode", "demo");
        }

        Map<String, Object> attack(Integer objectId, int dmg) {
            DemoMob target = null;
            for (DemoMob m : mobs) {
                if (!m.alive) {
                    continue;
                }
                if (objectId == null || m.objectId == objectId) {
                    target = m;
                    break;
                }
            }
            if (target == null) {
                return AgentJson.mapOf("ok", false, "error", "no_monster");
            }
            int before = target.hp;
            target.hp = Math.max(0, target.hp - dmg);
            if (target.hp == 0) {
                target.alive = false;
                drops.add(new DemoDrop(nextOid.getAndIncrement(), 50, 0, 0, target.x, target.y));
            }
            boolean faceLeft = target.x < x;
            return AgentJson.mapOf(
                    "ok", true,
                    "objectId", target.objectId,
                    "mobId", target.id,
                    "damage", dmg,
                    "hpBefore", before,
                    "hpAfter", target.hp,
                    "ranged", false,
                    "skill", 0,
                    "stance", faceLeft ? 5 : 4,
                    "mode", "demo",
                    "visible", true
            );
        }

        Map<String, Object> loot(Integer objectId) {
            DemoDrop found = null;
            int idx = -1;
            for (int i = 0; i < drops.size(); i++) {
                DemoDrop d = drops.get(i);
                if (objectId == null || d.objectId == objectId) {
                    found = d;
                    idx = i;
                    break;
                }
            }
            if (found == null) {
                return AgentJson.mapOf("ok", false, "error", "no_drop");
            }
            if (Math.abs(x - found.x) > 100 || Math.abs(y - found.y) > 80) {
                return AgentJson.mapOf(
                        "ok", false,
                        "error", "too_far",
                        "objectId", found.objectId,
                        "dx", Math.abs(x - found.x),
                        "dy", Math.abs(y - found.y)
                );
            }
            drops.remove(idx);
            if (found.meso > 0) {
                mesos += found.meso;
            }
            if (found.itemId > 0) {
                bag.add(AgentJson.mapOf("slot", bag.size() + 1, "itemId", found.itemId, "quantity", found.quantity));
            }
            return AgentJson.mapOf("ok", true, "objectId", found.objectId, "mode", "demo");
        }

        Map<String, Object> inventory() {
            return AgentJson.mapOf(
                    "tabs", AgentJson.mapOf("use", new ArrayList<>(bag), "equip", List.of(),
                            "setup", List.of(), "etc", List.of(), "cash", List.of(), "equipped", List.of()),
                    "mode", "demo"
            );
        }

        private static final class DemoMob {
            final int objectId;
            final int id;
            final String name;
            int hp;
            final int maxHp;
            final int x;
            final int y;
            boolean alive = true;

            DemoMob(int objectId, int id, String name, int hp, int maxHp, int x, int y) {
                this.objectId = objectId;
                this.id = id;
                this.name = name;
                this.hp = hp;
                this.maxHp = maxHp;
                this.x = x;
                this.y = y;
            }
        }

        private static final class DemoDrop {
            final int objectId;
            final int meso;
            final int itemId;
            final int quantity;
            final int x;
            final int y;

            DemoDrop(int objectId, int meso, int itemId, int quantity, int x, int y) {
                this.objectId = objectId;
                this.meso = meso;
                this.itemId = itemId;
                this.quantity = quantity;
                this.x = x;
                this.y = y;
            }
        }
    }
}

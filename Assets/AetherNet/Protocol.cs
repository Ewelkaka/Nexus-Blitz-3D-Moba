// Aether Rift protocol v1 DTOs (mirrors contracts/v1/*.schema.json).
// JsonUtility-compatible: plain [Serializable] classes, public fields only,
// no dictionaries. Unknown JSON keys are ignored (forward compatible).
// WARNING: absent nested objects deserialize as DEFAULT INSTANCES, not
// null (proven by Json_MissingNestedObjectDefaults). Never null-check
// a Vec2 to detect a missing key; use scalars (target, isMoving).
using System;

namespace AetherNet
{
    public static class Protocol
    {
        public const int Version = 1;
        public const string ClientName = "unity";
    }

    [Serializable]
    public class Vec2
    {
        public float x;
        public float y;
    }

    [Serializable]
    public class HelloData
    {
        public int protocol = Protocol.Version;
        public string client = Protocol.ClientName;
        public string build = "slice-0";
    }

    [Serializable]
    public class WelcomeData
    {
        public int protocol;
    }

    [Serializable]
    public class IncompatibleData
    {
        public int minProtocol;
    }

    [Serializable]
    public class EntityDto
    {
        public string id;
        public string type;
        public string team;
        public Vec2 pos;
        public float health;
        public float maxHealth;
        public string heroId;
        public int level;
        public bool isDead;
        public string target;
        public Vec2 targetPosition;
        public float mana;
        public float maxMana;
        public bool isMoving;
        public bool isStunned;
        public bool isRooted;
        public bool isCasting;
        public float shield;
        public double lastAttackTime;
        public double lastDamageTime;
        public string minionType;
        public string terrainType;
        public float radius;
        public int gold;
        public int xp;
        public ItemDto[] items;
        public double[] itemCooldowns;
        public double wardReadyAt;
        public int kills;
        public int deaths;
        public int assists;
        public int skillPoints;
        public AbilitySlots abilities;
    }

    [Serializable]
    public class AbilityDataDto
    {
        public string id;
        public float cooldown;
        public float manaCost;
        public float range;
    }

    [Serializable]
    public class AbilityStateDto
    {
        public AbilityDataDto data;
        public int level;
        public int maxLevel;
    }

    [Serializable]
    public class AbilitySlots
    {
        public AbilityStateDto q;
        public AbilityStateDto w;
        public AbilityStateDto e;
        public AbilityStateDto r;
    }

    [Serializable]
    public class ItemStatsDto
    {
        public float damage;
        public float health;
        public float cooldownReduction;
        public float moveSpeed;
        public float abilityPower;
        public float attackSpeed;
        public float armor;
        public float magicResistance;
        public float maxMana;
        public float critChance;
        public float critDamage;
        public float healthRegen;
        public float manaRegen;
    }

    [Serializable]
    public class ItemActiveDto
    {
        public string name;
        public string description;
        public string effect;
        public float value;
        public float duration;
        public float radius;
        public float cooldown;
    }

    [Serializable]
    public class ItemDto
    {
        public string id;
        public string name;
        public string description;
        public string icon;
        public int cost;
        public string category;
        public string tier;
        public ItemStatsDto stats;
        public string[] buildsFrom;
        public bool unique;
        public ItemActiveDto active;
    }

    [Serializable]
    public class WardDto
    {
        public string id;
        public float x;
        public float y;
        public string team;
        public string fromId;
        public double placedAt;
        public double expiresAt;
    }

    [Serializable]
    public class SnapshotData
    {
        public EntityDto[] entities;
        public WardDto[] wards;
        public string gameState;
    }

    [Serializable]
    public class GameInputData
    {
        public string type;
        public InputPayload data = new InputPayload();
    }

    [Serializable]
    public class InputPayload
    {
        public string key;
        public float x;
        public float y;
        public bool isWorld = true;
        public string itemId;
        public int itemIndex;
        public int slot;
    }

    [Serializable]
    public class LobbyPlayerDto
    {
        public string id;
        public string name;
        public string heroId;
        public string team;
        public bool isReady;
    }

    [Serializable]
    public class LobbyDto
    {
        public string id;
        public string mode;
        public string status;
        public LobbyPlayerDto[] players;
    }

    [Serializable]
    public class RankedProfileData
    {
        public string playerKey;
        public string token;
        public string name;
        public string season;
    }
}

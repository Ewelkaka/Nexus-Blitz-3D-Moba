// Shop catalog loader: exported Unity copy of game/items.ts
// (tools/shop/export-catalog.mts). Read-only; purchases go through
// GameClient.SendBuyItem/SendSellItem (server validates).
using System.Collections.Generic;
using UnityEngine;

namespace AetherGame
{
    public static class ShopCatalog
    {
        [System.Serializable]
        private class CatalogFile
        {
            public int version;
            public int count;
            public AetherNet.ItemDto[] items;
        }

        private static List<AetherNet.ItemDto> _items;
        private static readonly Dictionary<string, AetherNet.ItemDto> _byId =
            new Dictionary<string, AetherNet.ItemDto>();

        public static IReadOnlyList<AetherNet.ItemDto> Items
        {
            get {
                EnsureLoaded();
                return _items;
            }
        }

        public static AetherNet.ItemDto ById(string id)
        {
            EnsureLoaded();
            if (id != null && _byId.TryGetValue(id, out var item)) return item;
            return null;
        }

        private static void EnsureLoaded()
        {
            if (_items != null) return;
            _items = new List<AetherNet.ItemDto>();
            var asset = Resources.Load<TextAsset>("Shop/catalog");
            if (asset == null) {
                Debug.LogError("ShopCatalog: missing Assets/Resources/Shop/catalog.json");
                return;
            }
            try {
                var file = JsonUtility.FromJson<CatalogFile>(asset.text);
                if (file?.items == null) return;
                foreach (var item in file.items) {
                    if (item == null || string.IsNullOrEmpty(item.id)) continue;
                    _items.Add(item);
                    _byId[item.id] = item;
                }
            } catch (System.Exception e) {
                Debug.LogError("ShopCatalog: parse failed: " + e.Message);
            }
        }

        // Test hook: forget cached state (forces reload on next access).
        public static void ResetForTests()
        {
            _items = null;
            _byId.Clear();
        }
    }
}

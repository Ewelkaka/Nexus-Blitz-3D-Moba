// Shop (P): catalog browser (categories, prices, details), buy/sell,
// 6-slot inventory with active-item use + cooldowns. Server is truth:
// every transaction is pending until a snapshot confirms it (item
// appears/vanishes, gold moves), else a rejection message after 2s.
// The UI never assumes success and never writes game state.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class ShopController : MonoBehaviour
    {
        private static readonly string[] Categories = {
            "All", "Attack", "Defense", "Magic", "Mobility", "Critical", "Support", "Hybrid",
        };

        private GameObject _root;
        private Text _gold;
        private Text _detail;
        private Text _feedback;
        private Button _buyButton;
        private readonly List<GameObject> _rows = new List<GameObject>();
        private readonly List<Text> _invLabels = new List<Text>();
        private readonly List<Button> _sellButtons = new List<Button>();
        private readonly List<Button> _useButtons = new List<Button>();
        private string _category = "All";
        private string _selectedId;
        private string _pendingKind; // "buy"/"sell"/null
        private string _pendingItem;
        private int _pendingGold;
        private float _pendingAt;

        public bool IsOpen => _root != null && _root.activeSelf;

        public void Build(Transform parent)
        {
            _root = UiTheme.MakePanel(transform, "Shop", UiTheme.Veil);
            Stretch(_root.GetComponent<RectTransform>());
            transform.SetParent(parent, false);

            var card = UiTheme.MakePanel(_root.transform, "Card", UiTheme.Panel);
            UiTheme.Border(card, UiTheme.Gold);
            UiTheme.Place(card.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, 0f, 760f, 560f);
            var title = UiTheme.Label(card.transform, "Title", UiTheme.HeaderSize, UiTheme.Gold);
            UiTheme.Place(title.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -32f, 0f, 40f);
            title.text = "SHOP";
            _gold = UiTheme.Label(card.transform, "Gold", UiTheme.BodySize, UiTheme.Gold, TextAnchor.MiddleRight);
            UiTheme.Place(_gold.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -64f, -24f, 28f);

            var tabs = new GameObject("Tabs", typeof(RectTransform));
            tabs.transform.SetParent(card.transform, false);
            UiTheme.Place(tabs.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -104f, -16f, 36f);
            var tabLayout = tabs.AddComponent<HorizontalLayoutGroup>();
            tabLayout.spacing = 6f;
            tabLayout.childAlignment = TextAnchor.MiddleCenter;
            foreach (var c in Categories) {
                string cat = c;
                var b = UiTheme.Button(tabs.transform, "Tab_" + cat, cat, () => {
                    _category = cat;
                    ApplyFilter();
                });
                b.GetComponent<RectTransform>().sizeDelta = new Vector2(86f, 34f);
            }

            var scrollGo = new GameObject("List", typeof(RectTransform), typeof(ScrollRect));
            scrollGo.transform.SetParent(card.transform, false);
            UiTheme.Place(scrollGo.GetComponent<RectTransform>(), 0f, 0f, 0.55f, 1f, 0f, -340f, -8f, 196f);
            var scroll = scrollGo.GetComponent<ScrollRect>();
            scroll.horizontal = false;
            var content = new GameObject("Content", typeof(RectTransform));
            content.transform.SetParent(scrollGo.transform, false);
            var crt = content.GetComponent<RectTransform>();
            crt.anchorMin = new Vector2(0f, 1f);
            crt.anchorMax = new Vector2(1f, 1f);
            crt.offsetMin = new Vector2(8f, 0f);
            crt.offsetMax = new Vector2(-8f, 0f);
            var layout = content.AddComponent<VerticalLayoutGroup>();
            layout.spacing = 4f;
            layout.childForceExpandHeight = false;
            scroll.content = crt;
            foreach (var item in ShopCatalog.Items) {
                string id = item.id;
                var row = UiTheme.Button(content.transform, "Item_" + id,
                    $"{item.name}  —  {item.cost}g", () => Select(id));
                row.GetComponent<RectTransform>().sizeDelta = new Vector2(0f, 40f);
                var le = row.gameObject.AddComponent<LayoutElement>();
                le.preferredHeight = 40f;
                le.flexibleWidth = 1f;
                _rows.Add(row.gameObject);
            }
            crt.sizeDelta = new Vector2(0f, _rows.Count * 44f);

            _detail = UiTheme.Label(card.transform, "Detail", UiTheme.SmallSize, UiTheme.Text, TextAnchor.UpperLeft);
            UiTheme.Place(_detail.GetComponent<RectTransform>(), 0.55f, 0.35f, 1f, 1f, 0f, -340f, -16f, 200f);
            _buyButton = UiTheme.Button(card.transform, "Buy", "BUY", BuySelected);
            UiTheme.Place(_buyButton.GetComponent<RectTransform>(), 0.55f, 0.35f, 1f, 0.35f, 0f, 56f, -32f, 48f);
            _feedback = UiTheme.Label(card.transform, "Feedback", UiTheme.SmallSize, UiTheme.Teal);
            UiTheme.Place(_feedback.GetComponent<RectTransform>(), 0f, 0f, 1f, 0f, 0f, 148f, 0f, 26f);

            var inv = new GameObject("Inventory", typeof(RectTransform));
            inv.transform.SetParent(card.transform, false);
            UiTheme.Place(inv.GetComponent<RectTransform>(), 0f, 0f, 1f, 0f, 0f, 66f, -16f, 76f);
            var invLayout = inv.AddComponent<HorizontalLayoutGroup>();
            invLayout.spacing = 8f;
            invLayout.childAlignment = TextAnchor.MiddleCenter;
            for (int i = 0; i < 6; i++) {
                int slot = i;
                var cell = UiTheme.MakePanel(inv.transform, "Slot" + i, UiTheme.PanelLight);
                UiTheme.Border(cell, new Color(0.35f, 0.28f, 0.16f), 1f);
                cell.GetComponent<RectTransform>().sizeDelta = new Vector2(112f, 72f);
                var name = UiTheme.Label(cell.transform, "Item", UiTheme.SmallSize, UiTheme.Text);
                var nrt = name.GetComponent<RectTransform>();
                nrt.anchorMin = new Vector2(0f, 0.4f);
                nrt.anchorMax = new Vector2(1f, 1f);
                nrt.offsetMin = Vector2.zero;
                nrt.offsetMax = Vector2.zero;
                _invLabels.Add(name);
                var sell = UiTheme.Button(cell.transform, "Sell", "SELL", () => SellSlot(slot));
                var srt = sell.GetComponent<RectTransform>();
                srt.anchorMin = new Vector2(0f, 0f);
                srt.anchorMax = new Vector2(0.5f, 0.4f);
                srt.offsetMin = Vector2.zero;
                srt.offsetMax = Vector2.zero;
                _sellButtons.Add(sell);
                var use = UiTheme.Button(cell.transform, "Use", "USE", () => UseSlot(slot));
                var urt = use.GetComponent<RectTransform>();
                urt.anchorMin = new Vector2(0.5f, 0f);
                urt.anchorMax = new Vector2(1f, 0.4f);
                urt.offsetMin = Vector2.zero;
                urt.offsetMax = Vector2.zero;
                _useButtons.Add(use);
            }
            var close = UiTheme.Button(card.transform, "Close", "CLOSE (P)", () => SetOpen(false));
            UiTheme.Place(close.GetComponent<RectTransform>(), 0.5f, 0f, 0.5f, 0f, 0f, 30f, 220f, 44f);
            _root.SetActive(false);
        }

        private static void Stretch(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }

        public void SetOpen(bool open)
        {
            if (_root != null) _root.SetActive(open);
            if (open) {
                var client = AetherNet.GameClient.Instance;
                if (client != null) Refresh(client.MyEntity());
            }
        }

        private void Update()
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null || client.Phase != AetherNet.ClientPhase.InGame) {
                if (IsOpen) SetOpen(false);
                return;
            }
            if (Input.GetKeyDown(KeyCode.P)) SetOpen(!IsOpen);
        }

        private void Select(string id)
        {
            _selectedId = id;
            RefreshDetail();
        }

        private void ApplyFilter()
        {
            foreach (var row in _rows) {
                string id = row.name.Substring("Item_".Length);
                var item = ShopCatalog.ById(id);
                row.SetActive(item != null && (_category == "All" || item.category == _category));
            }
            RefreshDetail();
        }

        private void RefreshDetail()
        {
            var item = _selectedId != null ? ShopCatalog.ById(_selectedId) : null;
            if (_detail != null) {
                _detail.text = item == null ? "Select an item." : UiFormat.ItemDetail(item);
            }
            if (_buyButton != null) {
                _buyButton.interactable = item != null && _pendingKind == null;
            }
        }

        private void BuySelected()
        {
            var client = AetherNet.GameClient.Instance;
            var me = client?.MyEntity();
            var item = _selectedId != null ? ShopCatalog.ById(_selectedId) : null;
            if (client == null || me == null || item == null) return;
            if (me.gold < item.cost) {
                SetFeedback($"Need {item.cost}g — have {me.gold}g.", UiTheme.Red);
                return;
            }
            _pendingKind = "buy";
            _pendingItem = item.id;
            _pendingGold = me.gold;
            _pendingAt = Time.unscaledTime;
            SetFeedback($"Buying {item.name}…", UiTheme.Dim);
            client.SendBuyItem(item.id);
        }

        private void SellSlot(int slot)
        {
            var client = AetherNet.GameClient.Instance;
            var me = client?.MyEntity();
            if (client == null || me?.items == null || slot < 0 || slot >= me.items.Length) return;
            _pendingKind = "sell";
            _pendingItem = me.items[slot] != null ? me.items[slot].id : "";
            _pendingGold = me.gold;
            _pendingAt = Time.unscaledTime;
            SetFeedback("Selling…", UiTheme.Dim);
            client.SendSellItem(slot);
        }

        private void UseSlot(int slot)
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null) return;
            client.SendUseItem(slot);
            SetFeedback("Item used.", UiTheme.Teal);
        }

        private void SetFeedback(string text, Color c)
        {
            if (_feedback == null) return;
            _feedback.text = text;
            _feedback.color = c;
        }

        private static double NowMs()
        {
            return (System.DateTime.UtcNow - new System.DateTime(1970, 1, 1)).TotalMilliseconds;
        }

        public void Refresh(AetherNet.EntityDto me)
        {
            if (_gold != null) _gold.text = me != null ? $"Gold: {me.gold}" : "Gold: —";
            // Pending-confirm against authoritative snapshots.
            if (_pendingKind != null && me != null) {
                bool done = false;
                if (_pendingKind == "buy" && HasItem(me, _pendingItem) && me.gold < _pendingGold) {
                    SetFeedback($"Bought {_pendingItem}.", UiTheme.Teal);
                    done = true;
                } else if (_pendingKind == "sell" && !HasItem(me, _pendingItem) && me.gold > _pendingGold) {
                    SetFeedback("Sold.", UiTheme.Teal);
                    done = true;
                } else if (Time.unscaledTime - _pendingAt > 2f) {
                    SetFeedback("Rejected by server.", UiTheme.Red);
                    done = true;
                }
                if (done) { _pendingKind = null; RefreshDetail(); }
            }
            var items = me?.items;
            for (int i = 0; i < _invLabels.Count; i++) {
                var it = items != null && i < items.Length ? items[i] : null;
                _invLabels[i].text = it != null ? it.name : "— empty —";
                _sellButtons[i].interactable = it != null && _pendingKind == null;
                bool usable = it != null && it.active != null && CooldownReady(me, i);
                _useButtons[i].interactable = usable && _pendingKind == null;
            }
            RefreshDetail();
        }

        private static bool HasItem(AetherNet.EntityDto me, string id)
        {
            if (me?.items == null) return false;
            foreach (var it in me.items) {
                if (it != null && it.id == id) return true;
            }
            return false;
        }

        private static bool CooldownReady(AetherNet.EntityDto me, int slot)
        {
            if (me?.itemCooldowns == null || slot >= me.itemCooldowns.Length) return true;
            return NowMs() >= me.itemCooldowns[slot];
        }

        // Test hooks.
        public string FeedbackText => _feedback != null ? _feedback.text : null;
        public string PendingKind => _pendingKind;
        public int RowCount => _rows.Count;
    }
}

// Client-side ranked identity: a persistent random key + display name.
// NOTE: this is identification, not authentication — anyone holding a key
// can claim it. Production needs a real auth layer (report documents this).

const KEY = 'aether.playerKey';
const NAME_KEY = 'aether.playerName';

export function getPlayerKey(): string {
  try {
    let key = localStorage.getItem(KEY);
    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem(KEY, key);
    }
    return key;
  } catch {
    return `anon-${Math.random().toString(36).slice(2)}`;
  }
}

export function getPlayerName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || `Player_${Math.floor(Math.random() * 900 + 100)}`;
  } catch {
    return 'Riftwalker';
  }
}

export function setPlayerName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.slice(0, 24));
  } catch {
    /* ignore */
  }
}

const FRIENDS_KEY = 'aether.friends';

export function getFriends(): string[] {
  try {
    const raw = localStorage.getItem(FRIENDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((k): k is string => typeof k === 'string').slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function addFriend(key: string): string[] {
  const clean = key.trim().slice(0, 64);
  if (!/^[0-9a-fA-F-]{8,64}$/.test(clean)) return getFriends();
  const list = getFriends();
  if (!list.includes(clean)) list.push(clean);
  try {
    localStorage.setItem(FRIENDS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* ignore */
  }
  return getFriends();
}

export function removeFriend(key: string): string[] {
  const list = getFriends().filter((k) => k !== key);
  try {
    localStorage.setItem(FRIENDS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  return list;
}

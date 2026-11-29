export const MAX_HEARTS = 5

export const initialWallet = {
  gems: 500,
  freezes: 0,
  hearts: MAX_HEARTS,
  heartsUpdatedAt: 0,
  chestDay: null as string | null,
  chestReceipt: null as number | null,
  walletRev: 0,
  walletAt: 0,
  walletDeviceId: '',
}

type Wallet = typeof initialWallet
export type WalletVersion = Pick<Wallet, 'walletRev' | 'walletAt' | 'walletDeviceId'>
type LegacyWallet = { economyUpdatedAt?: number | null }

export function createDeviceId() {
  const webCrypto = globalThis.crypto
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID()
  const bytes = typeof webCrypto?.getRandomValues === 'function'
    ? webCrypto.getRandomValues(new Uint8Array(16))
    : Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

let deviceId: string | undefined
function walletDeviceId() {
  if (deviceId) return deviceId
  try {
    deviceId = localStorage.getItem('moli-wallet-device') || createDeviceId()
    localStorage.setItem('moli-wallet-device', deviceId)
  } catch {
    deviceId ??= createDeviceId()
  }
  return deviceId
}

export function advanceWallet(wallet: WalletVersion): WalletVersion {
  return { walletRev: wallet.walletRev + 1, walletAt: Date.now(), walletDeviceId: walletDeviceId() }
}

export function readWallet(state: Partial<Wallet> & LegacyWallet): Wallet {
  return {
    gems: state.gems ?? initialWallet.gems,
    freezes: state.freezes ?? initialWallet.freezes,
    hearts: state.hearts ?? initialWallet.hearts,
    heartsUpdatedAt: state.heartsUpdatedAt ?? initialWallet.heartsUpdatedAt,
    chestDay: state.chestDay ?? null,
    chestReceipt: state.chestReceipt ?? null,
    walletRev: state.walletRev ?? 0,
    walletAt: state.walletAt ?? state.economyUpdatedAt ?? state.chestReceipt ?? 0,
    walletDeviceId: state.walletDeviceId ?? '',
  }
}

export function compareWallet(a: WalletVersion, b: WalletVersion) {
  return a.walletRev - b.walletRev || a.walletAt - b.walletAt ||
    (a.walletDeviceId < b.walletDeviceId ? -1 : Number(a.walletDeviceId > b.walletDeviceId))
}

export function walletVersion({ walletRev, walletAt, walletDeviceId }: WalletVersion): WalletVersion {
  return { walletRev, walletAt, walletDeviceId }
}

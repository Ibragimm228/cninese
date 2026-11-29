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

let deviceId: string | undefined
function walletDeviceId() {
  if (deviceId) return deviceId
  try {
    deviceId = localStorage.getItem('moli-wallet-device') || crypto.randomUUID()
    localStorage.setItem('moli-wallet-device', deviceId)
  } catch {
    deviceId ??= crypto.randomUUID()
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

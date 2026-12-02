// Baylor Lab: "Stephen" or "Stephen & Craig" for duets
export const singersLabel = (item: { userDisplayName?: string, duetName?: string | null } | undefined | null) =>
  !item ? '' : item.duetName ? `${item.userDisplayName} & ${item.duetName}` : (item.userDisplayName ?? '')

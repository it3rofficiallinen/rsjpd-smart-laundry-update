export function formatDuration(hours: number): string {
  if (!hours || hours <= 0) return '-'
  // Aturan: >= 48 jam tampil dalam hari (X hari Y jam), di bawah itu dalam jam
  if (hours >= 48) {
    const days = Math.floor(hours / 24)
    const rem = Math.round(hours - days * 24)
    if (rem <= 0) return `${days} hari`
    return `${days} hari ${rem} jam`
  }
  const hrs = Math.round(hours)
  if (hrs < 1) return '< 1 jam'
  return `${hrs} jam`
}
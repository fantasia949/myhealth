/**
 * Deterministic k-means clustering with farthest-point initialization and
 * empty-cluster re-seeding so centroids are never NaN and cluster labels stay stable.
 */
export function deterministicKMeans(points: [number, number][], requestedK: number): number[] {
  const n = points.length
  if (n === 0) return []
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(points[i][0]) || !Number.isFinite(points[i][1])) {
      return new Array<number>(n).fill(0)
    }
  }
  const safeRequestedK = Number.isFinite(requestedK) ? Math.floor(requestedK) : 1
  const k = Math.max(1, Math.min(safeRequestedK, n))
  if (k === 1) return new Array<number>(n).fill(0)

  let firstIdx = 0
  for (let i = 1; i < n; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[firstIdx]
    if (ax < bx || (ax === bx && ay < by)) firstIdx = i
  }

  const centroids: [number, number][] = [[points[firstIdx][0], points[firstIdx][1]]]
  const distSqToPoint = (p: [number, number], c: [number, number]) => {
    const dx = p[0] - c[0]
    const dy = p[1] - c[1]
    return dx * dx + dy * dy
  }

  while (centroids.length < k) {
    let bestIdx = -1
    let bestDist = -1
    for (let i = 0; i < n; i++) {
      let minDist = Infinity
      for (let c = 0; c < centroids.length; c++) {
        const d = distSqToPoint(points[i], centroids[c])
        if (d < minDist) minDist = d
      }
      if (minDist > bestDist) {
        bestDist = minDist
        bestIdx = i
      }
    }
    if (bestIdx === -1 || bestDist === 0) break
    centroids.push([points[bestIdx][0], points[bestIdx][1]])
  }

  const clusterCount = centroids.length
  const assignments = new Array<number>(n).fill(0)

  for (let iter = 0; iter < 50; iter++) {
    let changed = false
    for (let i = 0; i < n; i++) {
      let bestC = 0
      let bestDist = Infinity
      for (let c = 0; c < clusterCount; c++) {
        const d = distSqToPoint(points[i], centroids[c])
        if (d < bestDist) {
          bestDist = d
          bestC = c
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC
        changed = true
      }
    }

    if (!changed && iter > 0) break

    const sumX = new Float64Array(clusterCount)
    const sumY = new Float64Array(clusterCount)
    const counts = new Int32Array(clusterCount)

    for (let i = 0; i < n; i++) {
      const c = assignments[i]
      sumX[c] += points[i][0]
      sumY[c] += points[i][1]
      counts[c] += 1
    }

    for (let c = 0; c < clusterCount; c++) {
      if (counts[c] > 0) {
        centroids[c] = [sumX[c] / counts[c], sumY[c] / counts[c]]
      } else {
        let farthestIdx = 0
        let farthestDist = -1
        for (let i = 0; i < n; i++) {
          const prevC = assignments[i]
          if (counts[prevC] <= 1) continue
          const d = distSqToPoint(points[i], centroids[prevC])
          if (d > farthestDist) {
            farthestDist = d
            farthestIdx = i
          }
        }
        const prevC = assignments[farthestIdx]
        if (counts[prevC] > 1) {
          counts[prevC] -= 1
          assignments[farthestIdx] = c
          counts[c] = 1
        }
        centroids[c] = [points[farthestIdx][0], points[farthestIdx][1]]
      }
    }
  }

  const used = new Map<number, { sumX: number; sumY: number; count: number }>()
  for (let i = 0; i < n; i++) {
    const c = assignments[i]
    const entry = used.get(c)
    if (entry) {
      entry.sumX += points[i][0]
      entry.sumY += points[i][1]
      entry.count += 1
    } else {
      used.set(c, { sumX: points[i][0], sumY: points[i][1], count: 1 })
    }
  }

  const ordered = [...used.entries()].sort((a, b) => {
    const ax = a[1].sumX / a[1].count
    const bx = b[1].sumX / b[1].count
    if (ax !== bx) return ax - bx
    return a[1].sumY / a[1].count - b[1].sumY / b[1].count
  })
  const remap = new Map<number, number>()
  ordered.forEach(([oldIdx], newIdx) => remap.set(oldIdx, newIdx))

  return assignments.map((c) => remap.get(c) ?? 0)
}

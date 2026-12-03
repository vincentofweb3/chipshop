const B32 = /^0x[0-9a-fA-F]{64}$/

/** What the chain says right now about ZhenAnchor and the wallet that would send the transaction. */
export interface AnchorChainState {
  /** ZhenAnchor.anchorer() */
  readonly anchorer: string
  /** ZhenAnchor.latestBlock() */
  readonly latestBlock: number
  /** ZhenAnchor.rootAt(snapshotBlock); undefined when nothing is anchored for it. */
  readonly rootAtSnapshot: string | undefined
  /** Current X Layer head. */
  readonly headBlock: number
  /** OKB balance of the sending wallet, in wei. */
  readonly balanceWei: bigint
}

export interface AnchorPlanInput {
  readonly root: string
  readonly snapshotBlock: number
  /** Address of the wallet that would send the transaction. */
  readonly me: string
  /** Warn when the balance is below this (wei). */
  readonly lowBalanceWei: bigint
  readonly chain: AnchorChainState
}

export type AnchorPlan =
  | { readonly action: 'anchor'; readonly warnings: readonly string[] }
  /** `fail` means a person should look (the run is marked failed); anything else is a clean no-op. */
  | { readonly action: 'skip'; readonly fail: boolean; readonly reason: string; readonly warnings: readonly string[] }

const skip = (reason: string, fail: boolean): AnchorPlan => ({ action: 'skip', fail, reason, warnings: [] })

/**
 * Decide what to do with this snapshot's root. Pure, so every rule is tested. ZhenAnchor itself refuses anything
 * wrong (wrong sender, non-increasing or future block), so these checks exist to fail early and to say why in plain words.
 */
export function planAnchor(input: AnchorPlanInput): AnchorPlan {
  const { root, snapshotBlock, me, chain } = input
  if (!B32.test(root)) return skip('The snapshot has no valid Merkle root. Run the merkle step before anchoring.', true)
  if (!Number.isInteger(snapshotBlock) || snapshotBlock <= 0) return skip('The snapshot has no valid block number.', true)

  if (chain.rootAtSnapshot !== undefined) {
    return chain.rootAtSnapshot.toLowerCase() === root.toLowerCase()
      ? skip(`Block ${snapshotBlock} is already anchored with this root. Nothing to do.`, false)
      : skip(`A different root is already anchored for block ${snapshotBlock}. It cannot be replaced; look into this.`, true)
  }
  if (me.toLowerCase() !== chain.anchorer.toLowerCase()) {
    return skip(`This wallet (${me}) is not the current anchorer (${chain.anchorer}). The owner must run setAnchorer first.`, true)
  }
  if (snapshotBlock <= chain.latestBlock) {
    return skip(`Block ${snapshotBlock} is not newer than the latest anchored block ${chain.latestBlock}.`, true)
  }
  if (snapshotBlock > chain.headBlock) return skip(`Snapshot block ${snapshotBlock} is ahead of the chain head ${chain.headBlock}.`, true)
  if (chain.balanceWei <= 0n) return skip('The anchorer wallet has no OKB. Fund it to anchor.', true)

  const warnings = chain.balanceWei < input.lowBalanceWei ? ['The anchorer wallet is running low on OKB. Top it up soon.'] : []
  return { action: 'anchor', warnings }
}

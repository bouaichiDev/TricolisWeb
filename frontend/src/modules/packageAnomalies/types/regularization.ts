export interface RegularizationRequest {
  id: string
  status: string
  statusLabel: string
  isPending: boolean
  articleCode: string | null
  description: string | null
  locationCode: string | null
  displayedQuantity: string
  requestedQuantity: string
  reviewedAt: string | null
  reviewerName: string | null
  reviewComment: string | null
  stockMovementId: string | null
  createdAt: string
}

export interface RegularizationMovement {
  id: string
  stockAdjustmentRequestId: string
  articleCode: string | null
  movementType: string
  quantity: string
  direction: 'inbound' | 'outbound'
  locationCode: string | null
  createdAt: string
}

/** Par article, ce que les mouvements approuvés pour ce colis ont retiré : le montant à corriger s'il revient. */
export interface ApprovedRegularization {
  stockItemId: string
  articleCode: string | null
  description: string | null
  quantity: string
}

export type RegularizeCause = 'corrects' | 'settled' | 'no_balance' | 'consumed' | 'untracked'

export interface RegularizeEffectArticle {
  orderLineId: string
  stockItemId: string | null
  articleCode: string | null
  name: string | null
  quantity: string
  effect: 'request' | 'final'
  cause: RegularizeCause
  onHand: string | null
  target: string | null
}

/** Ce que le geste fera (`RegularizationPreview`) : `request`, une demande part ; `final`, la décision est définitive. */
export interface RegularizeEffect {
  outcome: 'request' | 'final'
  refusal: string | null
  articles: RegularizeEffectArticle[]
}

export interface TacticalParameters {
  readonly deploymentBearing?: true;
  readonly mountedNeighbourBearing?: true;
  readonly version: "v43-tactics-1";
  readonly interval: number;
  readonly commitment: number;
  readonly switchMargin: number;
  readonly stalledSeconds: number;
  readonly progressDistance: number;
  readonly lateralCost: number;
  readonly backwardCost: number;
  readonly crowdingCost: number;
  readonly supportBenefit: number;
  readonly roleBenefit: number;
}
/** Provisional utility costs, not the 70/30 design priority or official balance. */
export const tacticalParameters: TacticalParameters = Object.freeze({
  version: "v43-tactics-1" as const,
  interval: .5,
  commitment: 1.5,
  switchMargin: 28,
  stalledSeconds: 3,
  progressDistance: 8,
  lateralCost: .65,
  backwardCost: 2,
  crowdingCost: 70,
  supportBenefit: 32,
  roleBenefit: 35,
});

import { RULES, type ArmKind, type Rules } from '../arms/kinds';
import { CANNONS } from '../rides/Cannon';
import type { Kind } from '../rides/Drive';
import { BATTERIES, type ShipKind } from '../ships/guns';

/** What a bolt may come out of, besides a craft: an arm in someone's hands, the guns of a machine of the sand, those of a ship. */
export type Shooter = ArmKind | Kind | ShipKind;

/** What its bolts are: how fast, how far, what they are worth, how loud, what one sees of them. */
export const LOADS: Record<Shooter, Pick<Rules, 'fast' | 'far' | 'power' | 'loud' | 'bolt'>> = { ...RULES, ...CANNONS, ...BATTERIES };

/** Nobody carries it in their hands. */
export const isLarge = (from: Shooter): from is Kind | ShipKind => !(from in RULES);

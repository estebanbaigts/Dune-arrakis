import { RULES, type ArmKind, type Rules } from '../arms/kinds';
import { CANNONS } from '../rides/Cannon';
import type { Kind } from '../rides/Drive';

/** What a bolt may come out of, besides a craft: an arm in someone's hands, the guns of a machine of the sand. */
export type Shooter = ArmKind | Kind;

/** What its bolts are: how fast, how far, what they are worth, how loud, what one sees of them. */
export const LOADS: Record<Shooter, Pick<Rules, 'fast' | 'far' | 'power' | 'loud' | 'bolt'>> = { ...RULES, ...CANNONS };

export const isMachine = (from: Shooter): from is Kind => from in CANNONS;

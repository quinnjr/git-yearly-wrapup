import type { Provider } from './types';

export type CardFormat = 'portrait' | 'landscape';

/** Exported JPEG size for each card format, in pixels. */
export const CARD_SIZE: Record<CardFormat, { width: number; height: number }> = {
	portrait: { width: 1080, height: 1350 },
	landscape: { width: 1200, height: 675 }
};

export interface CardUser {
	name: string;
	avatarSrc: string | null;
	handles: { provider: Provider; login: string }[];
}

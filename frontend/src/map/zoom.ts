import { useViewportStore, type ViewportStore } from '@xyflow/react';

/**
 * How much detail the board can show at the current zoom.
 * near: full cards with meta and link labels; mid: bigger titles only; far: coloured blocks and topic names.
 */
export type ZoomLevel = 'near' | 'mid' | 'far';

export const MID_ZOOM = 0.6;
export const FAR_ZOOM = 0.36;

export const levelOf = (zoom: number): ZoomLevel => (zoom >= MID_ZOOM ? 'near' : zoom >= FAR_ZOOM ? 'mid' : 'far');

const levelSelector = (s: ViewportStore) => levelOf(s.transform[2]);

// the selector returns a string, so a node only renders again when a threshold is crossed, not on every zoom step
export const useZoomLevel = () => useViewportStore(levelSelector);

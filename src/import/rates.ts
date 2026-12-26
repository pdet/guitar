/** Sample rate the note model works at. Kept apart so that asking for it does not load the model. */
export const MODEL_RATE = 22050;
/** Samples between two frames of everything the model reports. */
export const HOP = 256;
export const FPS = MODEL_RATE / HOP;

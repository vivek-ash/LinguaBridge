import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';

// GSAP runs the landing page. Motion runs UI state (swapping text, sliding
// pills) there and in the app. The two never drive the same element.
gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

/** Room for pinned scenes. Mirrors the `stage:` variant in index.css. */
export const STAGE = '(min-width: 1024px) and (min-height: 640px)';

export { gsap, ScrollTrigger, SplitText, useGSAP };

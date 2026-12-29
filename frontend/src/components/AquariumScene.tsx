// The water, plants, wood and sand behind the fish. Drawn wide and cut to the tank's shape, the sand always stays in view

// where a leaf stands, its height and how far it leans
type Leaf = [x: number, height: number, lean: number]

const FAR: Leaf[] = [[330, 190, 16], [355, 230, -14], [380, 170, 12], [500, 150, 11], [525, 180, -10], [640, 210, 15], [665, 170, -12]]
const MID: Leaf[] = [[20, 200, 18], [150, 240, 18], [180, 270, -16], [208, 200, 15], [740, 230, 16], [768, 190, -14], [800, 260, 18], [830, 210, -16], [950, 220, 18]]
const NEAR: Leaf[] = [[50, 140, -15], [88, 110, 16], [135, 120, -18], [318, 84, 15], [346, 62, -11], [232, 66, 14], [274, 58, 11], [842, 96, 14], [890, 170, 16], [925, 120, 14]]
const DARK: Leaf[] = [[108, 165, 20], [252, 84, -13], [868, 150, -20], [982, 130, -15]]

function Leaves({ leaves, ground, color }: { leaves: Leaf[]; ground: number; color: string }) {
  return (
    <path
      fill={color}
      d={leaves
        .map(
          ([x, h, l]) =>
            `M${x} ${ground} C${x - l} ${ground - h * 0.35} ${x - l * 1.3} ${ground - h * 0.75} ${x - l * 0.6} ${ground - h} C${x + l * 0.5} ${ground - h * 0.8} ${x + l * 0.7} ${ground - h * 0.35} ${x} ${ground} Z`,
        )
        .join(' ')}
    />
  )
}

export function AquariumScene() {
  return (
    <svg viewBox="0 0 1000 360" preserveAspectRatio="xMidYMax slice" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
      <Leaves leaves={FAR} ground={322} color="var(--color-water-far)" />
      <path d="M0 306 C200 290 400 314 570 302 C720 292 820 306 1000 298 V360 H0 Z" fill="var(--color-sand-far)" />
      <Leaves leaves={MID} ground={328} color="var(--color-plant-mid)" />
      <path
        d="M570 332 C600 300 620 262 666 250 C690 244 704 226 722 206 C718 236 706 254 686 264 C716 262 740 270 762 262 C744 284 704 284 678 288 C660 300 656 318 660 334 Z"
        fill="var(--color-wood)"
      />
      <path d="M0 326 C260 312 520 334 1000 320 V360 H0 Z" fill="var(--color-sand)" />
      <Leaves leaves={DARK} ground={338} color="var(--color-plant-dark)" />
      <Leaves leaves={NEAR} ground={342} color="var(--color-plant-near)" />
      <ellipse cx="430" cy="336" rx="34" ry="14" fill="#8d8a80" />
      <path d="M398 332 C406 320 440 316 456 327 C440 322 416 324 398 332 Z" fill="#a9a69b" />
      <ellipse cx="476" cy="341" rx="18" ry="8" fill="#77746b" />
    </svg>
  )
}

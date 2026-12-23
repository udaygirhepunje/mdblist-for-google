export interface MdblistLogoProps {
  size?: number;
  className?: string;
}

export function MdblistLogo({ size = 18, className }: MdblistLogoProps) {
  return (
    <svg
      class={className}
      viewBox="0 0 512 512"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <rect width="512" height="512" rx="84" fill="#4284ca" />
      <g transform="translate(0,512) scale(0.1,-0.1)" fill="#ffffff">
        <path d="M2008 3392 l452 -427 0 -328 c0 -191 -4 -327 -9 -325 -5 2 -196 180 -425 396 -228 215 -418 392 -421 392 -3 0 -5 -407 -5 -905 l0 -905 -275 0 -275 0 0 1265 0 1265 253 0 252 -1 453 -427z" />
        <path d="M4080 2555 l0 -1265 -280 0 -280 0 -2 905 -3 905 -406 -382 c-223 -211 -413 -389 -422 -397 -16 -12 -17 10 -17 317 l0 331 453 425 452 425 253 1 252 0 0 -1265z" />
      </g>
    </svg>
  );
}

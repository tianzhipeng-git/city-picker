import type { SVGProps } from "react"
import type {
  CivAdvisorId,
  CivDistrict,
  CivResource,
  CivWonderCategory,
  CivWonderIconKey,
  CivYieldKey,
} from "@/lib/civTypes"

export interface CivIconProps extends SVGProps<SVGSVGElement> {
  size?: number
}

/* ==================== 6 Civ Yields ==================== */

export function FoodIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#1c361a" stroke="#76c95b" strokeWidth="1.4" />
      <path
        d="M12 18.5V7.5M12 15.5c-2.6-.3-4.2-1.8-4.5-4.1 2.4.1 4.1 1.4 4.5 4.1Zm0-3.8c2.6-.3 4.2-1.8 4.5-4.1-2.4.1-4.1 1.4-4.5 4.1ZM12 9.2c-1.8-1-2.6-2.5-2.3-4.2 1.8.8 2.6 2.1 2.3 4.2Zm0 0c1.8-1 2.6-2.5 2.3-4.2-1.8.8-2.6 2.1-2.3 4.2Z"
        fill="#8de06e"
        stroke="#4f9939"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ProductionIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#382210" stroke="#df8b3e" strokeWidth="1.4" />
      <path
        d="M10.8 5.2h2.4l.5 1.8a5.2 5.2 0 0 1 1.5.6l1.6-1 1.7 1.7-1 1.6c.3.5.5 1 .6 1.5l1.8.5v2.4l-1.8.5a5.2 5.2 0 0 1-.6 1.5l1 1.6-1.7 1.7-1.6-1a5.2 5.2 0 0 1-1.5.6l-.5 1.8h-2.4l-.5-1.8a5.2 5.2 0 0 1-1.5-.6l-1.6 1-1.7-1.7 1-1.6a5.2 5.2 0 0 1-.6-1.5l-1.8-.5v-2.4l1.8-.5c.1-.5.3-1 .6-1.5l-1-1.6 1.7-1.7 1.6 1c.5-.3 1-.5 1.5-.6l.5-1.8Z"
        fill="#f0a254"
        stroke="#7c4212"
        strokeWidth="0.7"
      />
      <circle cx="12" cy="12" r="2.7" fill="#382210" stroke="#f6c989" strokeWidth="0.8" />
    </svg>
  )
}

export function GoldIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#3b2c0d" stroke="#f2c649" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="7.4" fill="#f5ce58" stroke="#9e7217" strokeWidth="1" />
      <rect x="9.4" y="9.4" width="5.2" height="5.2" rx="0.6" fill="#3b2c0d" stroke="#fff0b3" strokeWidth="0.8" />
    </svg>
  )
}

export function ScienceIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#10293d" stroke="#4dbbf0" strokeWidth="1.4" />
      <path
        d="M9.5 6.2h5M10.3 6.2v4.1l-3.7 6.1a1.5 1.5 0 0 0 1.3 2.2h8.2a1.5 1.5 0 0 0 1.3-2.2l-3.7-6.1V6.2"
        stroke="#8be0ff"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8.4 14.5h7.2l1.4 2.4a.8.8 0 0 1-.7 1.2H7.7a.8.8 0 0 1-.7-1.2l1.4-2.4Z" fill="#4dbbf0" />
      <circle cx="11" cy="13.2" r="0.9" fill="#d4f6ff" />
      <circle cx="13.4" cy="11.6" r="0.7" fill="#d4f6ff" />
    </svg>
  )
}

export function CultureIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#2d173b" stroke="#c077eb" strokeWidth="1.4" />
      <path
        d="M13.3 5.8v9.4a2.8 2.8 0 1 1-1.6-2.5V8.6l5-1.4v6.3a2.6 2.6 0 1 1-1.6-2.4V9.4l-1.8.5"
        stroke="#dfa8ff"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10.5" cy="15.2" r="1.8" fill="#c077eb" />
      <circle cx="15.1" cy="13.5" r="1.7" fill="#c077eb" />
    </svg>
  )
}

export function AppealIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#123229" stroke="#55d4a9" strokeWidth="1.4" />
      <path
        d="M12 5.4l1.7 3.7 4 .5-3 2.7.8 4-3.5-2-3.5 2 .8-4-3-2.7 4-.5L12 5.4Z"
        fill="#6ee3b9"
        stroke="#277d61"
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
      <path
        d="M6.4 14.5c1.1 2.4 3.1 3.7 5.6 3.7s4.5-1.3 5.6-3.7"
        stroke="#b5f5dc"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function CivYieldIcon({
  yieldKey,
  size = 16,
  ...rest
}: CivIconProps & { yieldKey: CivYieldKey }) {
  switch (yieldKey) {
    case "food":
      return <FoodIcon size={size} {...rest} />
    case "production":
      return <ProductionIcon size={size} {...rest} />
    case "gold":
      return <GoldIcon size={size} {...rest} />
    case "science":
      return <ScienceIcon size={size} {...rest} />
    case "culture":
      return <CultureIcon size={size} {...rest} />
    case "appeal":
      return <AppealIcon size={size} {...rest} />
  }
}

/* ==================== 8 Civ Districts ==================== */

export function CampusIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#13324a" stroke="#4dbbf0" strokeWidth="1.4" />
      <path d="M5.8 10.6L12 7.4l6.2 3.2L12 13.8 5.8 10.6Z" fill="#8adfff" />
      <path d="M8 12.2v3.2c1.2 1 2.6 1.5 4 1.5s2.8-.5 4-1.5v-3.2" stroke="#4dbbf0" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function CommercialIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#3a2c0f" stroke="#f2c649" strokeWidth="1.4" />
      <path d="M7.5 15.8h9M9 15.8V10m3 5.8V8.5m3 7.3V11" stroke="#fae08c" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M7 9.5l5-2.6 5 2.6" stroke="#f2c649" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function IndustrialIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#3a2310" stroke="#df8b3e" strokeWidth="1.4" />
      <path d="M7 16.5v-5l3.5 2.2v-2.2l3.5 2.2V8h3v8.5H7Z" fill="#f0a254" />
    </svg>
  )
}

export function TheaterIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#2f1840" stroke="#c077eb" strokeWidth="1.4" />
      <path d="M7.4 9.2c1.4-.9 3-.9 4.4 0v4.3c0 2-1 3.3-2.2 3.7-1.2-.4-2.2-1.7-2.2-3.7V9.2Z" fill="#dfa8ff" />
      <path d="M12.4 10.2c1.4-.8 2.9-.8 4.2 0v3.8c0 1.8-.9 3-2.1 3.3-1.2-.3-2.1-1.5-2.1-3.3v-3.8Z" fill="#9c56c7" stroke="#f1d4ff" strokeWidth="0.7" />
    </svg>
  )
}

export function HarborIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#132c45" stroke="#54a5de" strokeWidth="1.4" />
      <circle cx="12" cy="8.2" r="1.4" stroke="#9cd6ff" strokeWidth="1.3" />
      <path d="M12 9.6v7.1M9.2 11.4h5.6M7.6 13.8a4.5 4.5 0 0 0 8.8 0" stroke="#9cd6ff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function PreserveIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#13342a" stroke="#55d4a9" strokeWidth="1.4" />
      <path d="M12 6.8l4.4 6.2h-2.2l2.6 3.5H7.2l2.6-3.5H7.6L12 6.8Z" fill="#7be8c1" />
    </svg>
  )
}

export function HolySiteIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#2e2a20" stroke="#e8ddba" strokeWidth="1.4" />
      <path d="M12 6.6l4.6 3.2h-9.2L12 6.6Zm-3.6 4.4h7.2l1.2 2H7.2l1.2-2Zm.4 3h6.4v2.6H8.8V14Z" fill="#f5ecd0" />
    </svg>
  )
}

export function AerodromeIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <polygon points="12,2.5 20.2,7.2 20.2,16.8 12,21.5 3.8,16.8 3.8,7.2" fill="#1e2a38" stroke="#9aaec4" strokeWidth="1.4" />
      <path d="M12 6.6l1.3 4.1 4.2 1.8v1.3l-4.2-.8v2.7l1.6 1.2v.9L12 17l-2.9.8v-.9l1.6-1.2V13l-4.2.8v-1.3l4.2-1.8L12 6.6Z" fill="#d3e2f2" />
    </svg>
  )
}

export function CivDistrictIcon({
  district,
  size = 16,
  ...rest
}: CivIconProps & { district: CivDistrict }) {
  switch (district) {
    case "campus":
      return <CampusIcon size={size} {...rest} />
    case "commercial":
      return <CommercialIcon size={size} {...rest} />
    case "industrial":
      return <IndustrialIcon size={size} {...rest} />
    case "theater":
      return <TheaterIcon size={size} {...rest} />
    case "harbor":
      return <HarborIcon size={size} {...rest} />
    case "preserve":
      return <PreserveIcon size={size} {...rest} />
    case "holy_site":
      return <HolySiteIcon size={size} {...rest} />
    case "aerodrome":
      return <AerodromeIcon size={size} {...rest} />
  }
}

/* ==================== 6 Wonder Silhouettes ==================== */

export function GreatWallIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path
        d="M3.5 17.5h17v-6.2h-2.4v2h-2.1v-2h-2.5V8.5h1.5V6.5h-6v2h1.5v2.8H8v2H5.9v-2H3.5v6.2Z"
        fill="#f0cf82"
        stroke="#664b19"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <rect x="10.7" y="12.2" width="2.6" height="5.3" rx="1.2" fill="#3a2810" />
    </svg>
  )
}

export function ForbiddenCityIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M4 11.4c3.4-.5 5.8-2.2 8-4.4 2.2 2.2 4.6 3.9 8 4.4l-1.5 1.7H5.5L4 11.4Z" fill="#f3cf78" stroke="#6d4e16" strokeWidth="0.8" />
      <path d="M5.6 14.2c2.8-.3 4.8-1 6.4-2.1 1.6 1.1 3.6 1.8 6.4 2.1l-1 1.3H6.6l-1-1.3Z" fill="#e5b85c" />
      <rect x="6.5" y="15.5" width="11" height="3.2" fill="#b83b2e" stroke="#f3cf78" strokeWidth="0.7" />
      <rect x="10.8" y="16.2" width="2.4" height="2.5" fill="#2a1610" />
    </svg>
  )
}

export function MountainWonderIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M2.8 18.2L9.4 7.4l4.1 6.5 2.4-3.6 5.3 7.9H2.8Z" fill="#5cd4a2" stroke="#184a37" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M9.4 7.4l1.9 3.1-1.3.7-1.1-.9-1.1.9 1.6-3.8Z" fill="#f4fbff" />
    </svg>
  )
}

export function ObservatoryIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M5.5 15.5a6.5 6.5 0 0 1 13 0v2.5h-13v-2.5Z" fill="#5ec2f5" stroke="#153c59" strokeWidth="0.9" />
      <path d="M12.5 9.2l4.8-3.8 1.5 1.8-4.7 3.7" stroke="#e4f6ff" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="4.5" y="17.8" width="15" height="1.8" rx="0.8" fill="#c9a45c" />
    </svg>
  )
}

export function DamIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M3.5 9.5h17v8.2h-17V9.5Z" fill="#ec9a52" stroke="#5c3614" strokeWidth="0.9" />
      <path d="M6.8 11.4v6.3M10.3 11.4v6.3M13.7 11.4v6.3M17.2 11.4v6.3" stroke="#6acdf5" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M4 18.8c2-.9 4-.9 6 0s4 .9 6 0 2.5-.5 4 0" stroke="#9be4ff" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export function PagodaIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M12 4.5v2.2M8.2 9.4L12 6.7l3.8 2.7H8.2ZM6.6 13.4l5.4-3 5.4 3H6.6ZM5 17.5l7-3.2 7 3.2H5Z" fill="#f0c869" stroke="#664b19" strokeWidth="0.85" strokeLinejoin="round" />
      <rect x="8.6" y="17.5" width="6.8" height="2" fill="#c9a45c" />
    </svg>
  )
}

export function PotalaIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M3.5 18.5h17l-1.6-6.2h-2.5v-3.5h-8.8v3.5H5.1l-1.6 6.2Z" fill="#efe6d2" stroke="#695944" strokeWidth="0.85" strokeLinejoin="round" />
      <rect x="8.2" y="6.8" width="7.6" height="4.4" fill="#a83329" stroke="#f0c869" strokeWidth="0.8" />
      <path d="M7.6 6.8h8.8l-.8-1.4H8.4l-.8 1.4Z" fill="#f5d37f" />
    </svg>
  )
}

export function TerracottaIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="7.2" r="2.5" fill="#d99a6c" stroke="#5e3a22" strokeWidth="0.85" />
      <path d="M8 10.6h8l.9 5.2H7.1l.9-5.2Z" fill="#c47e52" stroke="#5e3a22" strokeWidth="0.85" strokeLinejoin="round" />
      <path d="M8.8 15.8v3.4h2.5v-3.4m1.4 0v3.4h2.5v-3.4" stroke="#e8b88e" strokeWidth="1.2" />
    </svg>
  )
}

export function GrottoIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M4 19V7.5L9.5 5l5.5 1.2L20 8v11H4Z" fill="#b3804c" stroke="#57391c" strokeWidth="0.85" strokeLinejoin="round" />
      <path d="M8.5 19v-6.2a3.5 3.5 0 0 1 7 0V19h-7Z" fill="#2b1e14" stroke="#f0c869" strokeWidth="0.9" />
      <path d="M7.5 11.4L12 9l4.5 2.4" stroke="#f5d37f" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  )
}

export function BridgeIcon({ size = 18, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M3 15.2h18" stroke="#f0c869" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M7.2 6.5v10.5M16.8 6.5v10.5" stroke="#d9594c" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M7.2 7.4L3.5 15M7.2 7.4L12 15M16.8 7.4L12 15M16.8 7.4L20.5 15" stroke="#fae0a0" strokeWidth="0.9" />
      <path d="M3.5 18.2c2.2-.8 4.4-.8 6.6 0s4.4.8 6.6 0c1.4-.5 2.6-.6 3.8-.3" stroke="#6acdf5" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export function CivWonderIcon({
  iconKey,
  category,
  size = 18,
  ...rest
}: CivIconProps & { iconKey?: CivWonderIconKey; category?: CivWonderCategory }) {
  const resolved: CivWonderIconKey =
    iconKey ??
    (category === "natural"
      ? "mountain"
      : category === "scientific"
        ? "observatory"
        : category === "engineering"
          ? "dam"
          : "pagoda")

  switch (resolved) {
    case "great_wall":
      return <GreatWallIcon size={size} {...rest} />
    case "forbidden_city":
      return <ForbiddenCityIcon size={size} {...rest} />
    case "potala":
      return <PotalaIcon size={size} {...rest} />
    case "terracotta":
      return <TerracottaIcon size={size} {...rest} />
    case "grotto":
      return <GrottoIcon size={size} {...rest} />
    case "mountain":
      return <MountainWonderIcon size={size} {...rest} />
    case "observatory":
      return <ObservatoryIcon size={size} {...rest} />
    case "dam":
      return <DamIcon size={size} {...rest} />
    case "pagoda":
      return <PagodaIcon size={size} {...rest} />
    case "bridge":
      return <BridgeIcon size={size} {...rest} />
  }
}

/* ==================== 4 Advisors ==================== */

export function DomesticAdvisorIcon({ size = 20, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#15362a" stroke="#6ad19e" strokeWidth="1.4" />
      <path d="M5.8 12.2L12 7l6.2 5.2v5.8h-4.4v-3.6h-3.6V18H5.8v-5.8Z" fill="#7be8b3" />
    </svg>
  )
}

export function EconomicAdvisorIcon({ size = 20, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#3a2c0f" stroke="#f2c649" strokeWidth="1.4" />
      <path d="M6.5 16.5l3.7-4 2.7 2.2 4.6-6M14.5 8.7h3v3" stroke="#fae08c" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function CulturalAdvisorIcon({ size = 20, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#2e1740" stroke="#c47eed" strokeWidth="1.4" />
      <path d="M7.5 16.5h9M8.5 16.5c0-4.2 1.6-7.6 3.5-9.2 1.9 1.6 3.5 5 3.5 9.2M12 7.3v9.2" stroke="#e4b8ff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function DefenseAdvisorIcon({ size = 20, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.5" fill="#132e42" stroke="#5ab9ed" strokeWidth="1.4" />
      <path d="M12 6.2l5.2 2.1v4.1c0 3.2-2.2 5.3-5.2 6.4-3-1.1-5.2-3.2-5.2-6.4V8.3L12 6.2Z" fill="#6cc8f7" fillOpacity="0.28" stroke="#8ad9ff" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M12 9.4v5.2M9.4 12h5.2" stroke="#dff5ff" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function CivAdvisorIcon({
  advisor,
  size = 20,
  ...rest
}: CivIconProps & { advisor: CivAdvisorId }) {
  switch (advisor) {
    case "domestic":
      return <DomesticAdvisorIcon size={size} {...rest} />
    case "economic":
      return <EconomicAdvisorIcon size={size} {...rest} />
    case "cultural":
      return <CulturalAdvisorIcon size={size} {...rest} />
    case "defense":
      return <DefenseAdvisorIcon size={size} {...rest} />
  }
}

/* ==================== Resource Badge & Cartographic Emblems ==================== */

export function CivResourceIcon({
  resource,
  size = 16,
  ...rest
}: CivIconProps & { resource: CivResource }) {
  const palette: Record<CivResource, [string, string, string]> = {
    rice: ["#1c331e", "#9ee070", "稻"],
    wheat: ["#332a14", "#e6c665", "麦"],
    tea: ["#143022", "#68d18a", "茶"],
    silk: ["#301930", "#e89be0", "丝"],
    spices: ["#361a14", "#e8784d", "椒"],
    citrus: ["#362312", "#f5a945", "橘"],
    jade: ["#13332b", "#5cd9b5", "玉"],
    fish: ["#122a3b", "#6ac4f0", "渔"],
    horses: ["#302317", "#d6a874", "马"],
    wine: ["#331622", "#cf6b8a", "酒"],
    porcelain: ["#162b3b", "#8ad4f5", "瓷"],
  }
  const [bg, fg, glyph] = palette[resource]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="12" cy="12" r="10.2" fill={bg} stroke={fg} strokeWidth="1.4" />
      <text
        x="12"
        y="16.2"
        textAnchor="middle"
        fill={fg}
        fontSize="11.5"
        fontWeight="700"
        fontFamily="Songti SC, Noto Serif SC, Georgia, serif"
      >
        {glyph}
      </text>
    </svg>
  )
}

export function ChinaEmblemIcon({ size = 24, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" {...rest}>
      <circle cx="16" cy="16" r="15" fill="#171007" />
      <circle cx="16" cy="16" r="13.8" fill="#c9a45c" />
      <circle cx="16" cy="16" r="11.4" fill="#9c2c23" />
      <path
        d="M16 7.4l2.2 5.4 5.8.5-4.4 3.8 1.3 5.7-4.9-3-4.9 3 1.3-5.7-4.4-3.8 5.8-.5L16 7.4Z"
        fill="#fae3a0"
      />
    </svg>
  )
}

export function CompassRoseIcon({ size = 36, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" {...rest}>
      <circle cx="32" cy="32" r="28" fill="#101d2c" fillOpacity="0.72" stroke="#c9a45c" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="22" stroke="#ecd08e" strokeOpacity="0.35" strokeDasharray="2 3" />
      <polygon points="32,8 36,32 32,32" fill="#f7e3ad" />
      <polygon points="32,8 28,32 32,32" fill="#b4392c" />
      <polygon points="56,32 32,36 32,32" fill="#d8b263" />
      <polygon points="56,32 32,28 32,32" fill="#84642d" />
      <polygon points="32,56 28,32 32,32" fill="#d8b263" />
      <polygon points="32,56 36,32 32,32" fill="#84642d" />
      <polygon points="8,32 32,28 32,32" fill="#d8b263" />
      <polygon points="8,32 32,36 32,32" fill="#84642d" />
      <circle cx="32" cy="32" r="4.5" fill="#122131" stroke="#ecd08e" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="1.8" fill="#f7e3ad" />
    </svg>
  )
}

export function LensIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="11" cy="11" r="6.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M16.1 16.1L20.5 20.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M8.5 9.2a3.3 3.3 0 0 1 4.4-1.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function TradeRouteIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <circle cx="5.5" cy="17" r="2.3" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="18.5" cy="7" r="2.3" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7.6 15.6c2.6-2.5 4.8-2.2 8.8-7.2" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.8 2.4" strokeLinecap="round" />
    </svg>
  )
}

export function ExplorerIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 9.5h17M9.5 9.5v10M15 13.5l2 2 2-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function ZoomInIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M12 6v12M6 12h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function ZoomOutIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M6 12h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function ResetViewIcon({ size = 16, ...rest }: CivIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...rest}>
      <path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3M4.5 12V7.8M4.5 12h4.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

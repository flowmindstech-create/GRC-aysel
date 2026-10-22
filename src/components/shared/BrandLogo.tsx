import Image from 'next/image'

// Brend aktivləri public/brand/ altındadır. Ölçü nisbətləri PNG-lərin özündən götürülüb
// ki, width/height verəndə şəkil dartılmasın.
const MARK_RATIO = 374 / 474  // en / hündürlük — yalnız "G" qalxan nişanı
const LOGO_RATIO = 1156 / 474 // en / hündürlük — nişan + "GRCell" + alt yazılar

interface BrandMarkProps {
  /** Hündürlük, px */
  size?: number
  className?: string
}

/** Yalnız nişan. Yanında "GRCell" mətni olduğu üçün dekorativdir (alt=""). */
export function BrandMark({ size = 36, className }: BrandMarkProps) {
  return (
    <Image
      src="/brand/grcell-mark.png"
      alt=""
      width={Math.round(size * MARK_RATIO)}
      height={size}
      className={className}
      priority
    />
  )
}

interface BrandLogoProps {
  /** Hündürlük, px */
  height?: number
  /**
   * compact — nişan + "GRCell" (menyu kimi kiçik yerlər üçün; alt yazılar bu ölçüdə oxunmur)
   * full    — alt yazılarla birlikdə ("Integrated Risk Management", "Global Governance")
   */
  variant?: 'compact' | 'full'
  className?: string
}

/** Nişan + yazı. Tək başına dayandığı üçün alt mətni var. */
export function BrandLogo({ height = 40, variant = 'compact', className }: BrandLogoProps) {
  return (
    <Image
      src={variant === 'full' ? '/brand/grcell-logo.png' : '/brand/grcell-lockup.png'}
      alt="GRCell — Integrated Risk Management"
      width={Math.round(height * LOGO_RATIO)}
      height={height}
      className={className}
      priority
    />
  )
}

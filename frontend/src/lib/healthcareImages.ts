export type HealthcareImageCategory =
  | 'general-consultation'
  | 'senior-care'
  | 'family-child'
  | 'community-outreach'
  | 'community-camp'
  | 'digital-consultation'
  | 'womens-care';

export interface HealthcareImageAsset {
  id: string;
  filename: string;
  src: string;
  alt: string;
  caption: string;
  category: HealthcareImageCategory;
}

interface ImageMetadata {
  alt: string;
  caption: string;
  category: HealthcareImageCategory;
}

const IMAGE_METADATA_BY_FILENAME: Record<string, ImageMetadata> = {
  'image.png': {
    alt: 'Illustrative photograph of a male doctor consulting an adult female patient in a clinic',
    caption: 'General Medical Consultation',
    category: 'general-consultation',
  },
  'image copy.png': {
    alt: 'Illustrative photograph of a female doctor consulting an elderly male patient',
    caption: 'Senior & Elderly Care Consultation',
    category: 'senior-care',
  },
  'image copy 2.png': {
    alt: 'Illustrative photograph of a doctor examining a young child with a stethoscope while the mother sits nearby',
    caption: 'Family & Child Healthcare',
    category: 'family-child',
  },
  'image copy 3.png': {
    alt: 'Illustrative photograph of a doctor checking an elderly woman at an outdoor community health desk',
    caption: 'Community Senior Health Checkup',
    category: 'community-outreach',
  },
  'image copy 4.png': {
    alt: 'Illustrative photograph of a doctor holding a tablet while discussing care options with an adult male patient',
    caption: 'Clear Consultation Planning',
    category: 'digital-consultation',
  },
  'image copy 5.png': {
    alt: 'Illustrative photograph of a female doctor consulting with an adult female patient in a clinic',
    caption: "Women's & Primary Healthcare",
    category: 'womens-care',
  },
  'image copy 6.png': {
    alt: 'Illustrative photograph of two doctors conducting a community medical camp with local families',
    caption: 'Community Medical Camp & Access',
    category: 'community-camp',
  },
};

const discoveredModules = import.meta.glob<string>(
  '../../images to insert/*.{png,jpg,jpeg,webp,avif,PNG,JPG,JPEG,WEBP,AVIF}',
  {
    eager: true,
    import: 'default',
  },
);

function extractFilename(modulePath: string): string {
  const normalized = modulePath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || modulePath;
}

function buildFallbackAlt(filename: string): string {
  const baseName = filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  return `Illustrative healthcare photograph (${baseName || 'ilajsathi.com'})`;
}

export const HEALTHCARE_IMAGES: HealthcareImageAsset[] = Object.entries(discoveredModules)
  .map(([modulePath, src]) => {
    const filename = extractFilename(modulePath);
    const metadata = IMAGE_METADATA_BY_FILENAME[filename];

    return {
      id: filename.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      filename,
      src,
      alt: metadata?.alt ?? buildFallbackAlt(filename),
      caption: metadata?.caption ?? 'Illustrative Healthcare Moment',
      category: metadata?.category ?? 'general-consultation',
    };
  })
  .sort((a, b) => a.filename.localeCompare(b.filename, 'en', { numeric: true, sensitivity: 'base' }));

export function getHealthcareImageByFilename(filename: string): HealthcareImageAsset | undefined {
  return HEALTHCARE_IMAGES.find((image) => image.filename === filename);
}

export function getHealthcareImageByCategory(
  category: HealthcareImageCategory,
): HealthcareImageAsset | undefined {
  return HEALTHCARE_IMAGES.find((image) => image.category === category) ?? HEALTHCARE_IMAGES[0];
}

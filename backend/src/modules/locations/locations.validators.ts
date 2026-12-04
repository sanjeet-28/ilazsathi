import { z } from 'zod';

export const suggestLocationsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(3, 'Enter at least 3 characters to search locations')
    .max(150, 'Location query is too long'),
});

export const reverseLocationQuerySchema = z.object({
  lat: z.coerce
    .number({ message: 'Latitude must be a valid number' })
    .finite('Latitude must be a finite number')
    .min(-90, 'Latitude must be between -90 and 90')
    .max(90, 'Latitude must be between -90 and 90'),
  lon: z.coerce
    .number({ message: 'Longitude must be a valid number' })
    .finite('Longitude must be a finite number')
    .min(-180, 'Longitude must be between -180 and 180')
    .max(180, 'Longitude must be between -180 and 180'),
});

export type SuggestLocationsQuery = z.infer<typeof suggestLocationsQuerySchema>;
export type ReverseLocationQuery = z.infer<typeof reverseLocationQuerySchema>;

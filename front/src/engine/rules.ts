// Written by the API's `laravel front:contract`. Don't edit it by hand.

/** How close, how far and how wide things may be. `laravel front:contract` gives the front-end its copy. */
export const RULES = {
  /** Parts up to this far apart still touch. */
  contact_tolerance_mm: 1,
  /** Gaps this much under the minimum are only rounding. */
  gap_tolerance_mm: 0.2,
  /** How much wider than the usual gap a hinge can still bridge. */
  hinge_reach_mm: 3,
  /** Room a telescopic slide needs on each side of the drawer box, unless the mechanism says otherwise. */
  slide_clearance_mm: 12.7,
  /** The widest gap a slide can still bridge. */
  max_slide_clearance_mm: 40,
  /** Hinges open this far unless something says otherwise. */
  hinge_limit_deg: 110,
  /** Flaps, which open upwards, stop at this. */
  flap_limit_deg: 100,
  /** Sheets up to this thick are only good for backs and drawer bottoms. */
  thin_sheet_mm: 8,
} as const

/** How much of something the API accepts, for the forms of the front-end to stop at the same place. */
export const LIMITS = {
  /** The least width and height of a door, window or passage. */
  opening_min_mm: 200,
  opening_max_width_mm: 6000,
  opening_max_height_mm: 3500,
  opening_max_sill_mm: 3000,
  light_max_height_mm: 6000,
  light_min_length_mm: 100,
  light_max_length_mm: 10000,
  light_min_lumens: 10,
  light_max_lumens: 20000,
  light_min_kelvin: 1800,
  light_max_kelvin: 8000,
  /** How far off the floor furniture may hang in a house. */
  furniture_max_elevation_mm: 3000,
  /** How far off the floor an imported 3D model may be. */
  object_max_elevation_mm: 10000,
  /** Degrees away from a square cut. */
  cut_min_deg: 1,
  cut_max_deg: 80,
} as const

/**
 * The furniture's default fastening: the front-end spaces screws `screw_spacing_mm` apart (nails `nail_spacing_mm`),
 * keeping them `edge_distance_mm` from the ends of the joint. Missing fields take their defaults.
 */
export const DEFAULT_FASTENING = {
  wood_method: 'screws',
  metal_method: 'weld',
  screw_spacing_mm: 150,
  edge_distance_mm: 40,
  nail_spacing_mm: 100,
} as const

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
}

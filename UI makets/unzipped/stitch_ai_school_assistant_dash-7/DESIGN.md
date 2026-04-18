# Design System Strategy: Scholastic Intelligence

## 1. Overview & Creative North Star
This design system is built to transform the administrative experience from a chore of data entry into a high-end editorial journey. The Creative North Star for this system is **"The Scholastic Oracle."** 

Unlike generic dashboards that rely on cluttered grids and heavy borders, this system treats information as a curated narrative. We avoid the "template" look by utilizing **intentional asymmetry**, high-contrast typography scales, and a depth model inspired by architectural layering. The goal is to provide school administrators with a sense of calm authority and technological sophistication.

## 2. Color & Tonal Architecture
The palette is rooted in deep indigos and cool slates to evoke institutional trust, but it is applied through a modern, non-linear lens.

### The "No-Line" Rule
**Strict Mandate:** Designers are prohibited from using 1px solid borders to define sections or containers. 
Structure must be achieved through:
- **Tonal Shifts:** Placing a `surface-container-lowest` card against a `surface-container-low` background.
- **Vertical Rhythm:** Using generous whitespace from the spacing scale to imply boundaries.
- **Soft Shadows:** Using the elevation principles defined in Section 4.

### Surface Hierarchy & Nesting
We treat the UI as a series of physical layers—like stacked sheets of fine, semi-translucent paper.
- **Base Layer:** `surface` (#f8f9ff) for the main canvas.
- **Secondary Regions:** `surface-container-low` (#eff4ff) for sidebars or secondary content areas.
- **Interaction Cards:** `surface-container-lowest` (#ffffff) for primary data modules to provide a "pop" of clarity.
- **Active Overlays:** `surface-container-high` (#dce9ff) for hover states or tertiary fly-outs.

### The Glass & Gradient Rule
To move beyond "flat" design, use **Glassmorphism** for floating elements (like the collapsible sidebar or modal headers). Use `surface` colors at 80% opacity with a `backdrop-blur` of 12px-20px. 
**Signature Texture:** For primary action buttons and hero data visualizations, apply a subtle linear gradient from `primary` (#5450c1) to `primary-container` (#8c88fd) at a 135-degree angle to add "visual soul" and depth.

## 3. Typography: The Editorial Voice
We use **Inter** not just for legibility, but as a tool for hierarchy. The system relies on extreme scale variance to guide the eye.

- **Display Scale (`display-lg` to `display-sm`):** Reserved for high-level AI insights and "at-a-glance" school metrics. These should be set with tight letter-spacing (-0.02em) to feel authoritative.
- **Headline & Title:** Used for module headers. Use `on-surface` (#05345c) for maximum contrast against the soft backgrounds.
- **Body & Label:** Use `on-surface-variant` (#3d618c) for secondary information to reduce cognitive load. 

**Editorial Tip:** Use `label-sm` in all-caps with 0.05em tracking for category tags above headlines to create a sophisticated, "published" feel.

## 4. Elevation & Depth
Hierarchy is conveyed through **Tonal Layering** rather than structural lines.

- **The Layering Principle:** Depth is achieved by "stacking" surface tiers. A `surface-container-lowest` card placed on a `surface-container-low` background creates a natural lift that feels organic rather than artificial.
- **Ambient Shadows:** When an element must "float" (e.g., a dropdown or a critical alert), use a shadow with a blur radius of 24px-40px at 4%-6% opacity. **Crucial:** The shadow color must not be pure black; use a tinted version of `on-surface` (#05345c) to mimic natural ambient light.
- **The "Ghost Border" Fallback:** If a boundary is required for accessibility, use the `outline-variant` (#91b4e4) at **15% opacity**. Never use 100% opaque borders.

## 5. Components
Each component must feel like a custom-tooled instrument, not an off-the-shelf part.

### Buttons
- **Primary:** Gradient fill (`primary` to `primary-container`), `md` (0.75rem) or `lg` (1rem) corner radius. 
- **Secondary:** `surface-container-lowest` background with a `Ghost Border`.
- **Tertiary:** Pure text using `primary` (#5450c1) with an underline that appears only on hover.

### Cards & Data Modules
- **Rule:** Forbid divider lines. Separate content using `title-sm` headers and `body-md` content with a 16px vertical gap. 
- **AI Insights:** Use a `tertiary-container` (#69f6b8) background with `on-tertiary-container` (#005a3c) text to highlight AI-generated suggestions or positive school metrics.

### Input Fields
- Avoid the "boxed" look. Use a `surface-container-low` fill with a bottom-only `outline` (#5a7da9) that expands to a full `primary` ghost border upon focus.

### Additional Signature Components
- **Insight Badges:** Small, pill-shaped chips (`full` roundedness) using `secondary-container` for neutral data or `error-container` for urgent tasks.
- **Collapsible Sidebar:** Use Glassmorphism (80% opacity `surface-dim`) to allow the dashboard's background gradients to subtly bleed through, maintaining a sense of space.

## 6. Do’s and Don’ts

### Do:
- **Do** use `surface-container-highest` for hover states on list items instead of changing text color.
- **Do** lean into white space. If a section feels cramped, increase the padding to the next step in the scale rather than adding a border.
- **Do** use `tertiary` (#006d4a) for "Success" states to maintain a professional, academic "Emerald" feel rather than a neon "app" green.

### Don't:
- **Don't** use pure black (#000000) for text. Always use `on-surface` (#05345c) to maintain tonal harmony with the deep indigo primary.
- **Don't** use standard 1px dividers between list items. Use a 4px-8px vertical gap.
- **Don't** use shadows on every card. Reserve elevation for elements that are physically "above" the layout (modals, tooltips, floating headers).
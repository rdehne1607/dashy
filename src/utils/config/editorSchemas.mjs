import DashySchema from './ConfigSchema.json' with { type: 'json' };
const sectionProps = DashySchema.properties.sections.items.properties;
const displayProps = sectionProps.displayData.properties;
export const SECTION_SCHEMA = {
  type: 'object',
  required: DashySchema.properties.sections.items.required,
  properties: {
    name: sectionProps.name,
    icon: sectionProps.icon,
    displayData: {
      type: 'object',
      title: sectionProps.displayData.title,
      description: sectionProps.displayData.description,
      properties: {
        sortBy: displayProps.sortBy,
        rows: displayProps.rows,
        cols: displayProps.cols,
        collapsed: displayProps.collapsed,
        hideForGuests: displayProps.hideForGuests,
      },
    },
  },
};


const pagesSchema = DashySchema.properties.pages;
const itemProps = pagesSchema.items.properties;
export const PAGES_SCHEMA = {
  type: 'array',
  title: pagesSchema.title,
  description: pagesSchema.description,
  items: {
    type: 'object',
    title: pagesSchema.items.title,
    required: pagesSchema.items.required,
    properties: {
      name: itemProps.name,
      path: itemProps.path,
      displayData: {
        type: 'object',
        title: 'Display (see docs for more options)',
        properties: {
          hideForGuests: itemProps.displayData.properties.hideForGuests,
        },
      },
    },
  },
};


/* Strip oneOf/anyOf/allOf branches that are pure AJV constraints (e.g. just
 * `{ required: [...] }`). vue-vanilla's OneOfRenderer otherwise tries to build
 * a tab switcher from variants that have no renderable shape, leading to
 * `indexedOneOfRenderInfos[selectedIndex] is undefined`. Renderable variants
 * (those with properties/items/type/etc.) are kept intact. */
const RENDERABLE_KEYS = ['properties', 'items', 'type', '$ref', 'enum', 'const'];
const isRenderableVariant = (v) => v && typeof v === 'object'
  && RENDERABLE_KEYS.some((k) => Object.prototype.hasOwnProperty.call(v, k));

export function sanitizeSchemaForRender(node) {
  if (Array.isArray(node)) return node.map(sanitizeSchemaForRender);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if ((k === 'oneOf' || k === 'anyOf' || k === 'allOf') && Array.isArray(v)) {
      if (!v.some(isRenderableVariant)) continue;
      out[k] = v.map(sanitizeSchemaForRender);
    } else {
      out[k] = sanitizeSchemaForRender(v);
    }
  }
  return out;
}

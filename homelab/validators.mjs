// Generate browser validators from trusted project schemas at build time.
// JSONForms normally compiles these with the Function constructor in the browser.
import Ajv from 'ajv';
import formats from 'ajv-formats';
import standalone from 'ajv/dist/standalone/index.js';
import { writeFileSync } from 'node:fs';
import schema from '../src/utils/config/ConfigSchema.json' with {type:'json'};
import { PAGES_SCHEMA, SECTION_SCHEMA, sanitizeSchemaForRender } from '../src/utils/config/editorSchemas.mjs';

function compile(input, editor) {
  const ajv = new Ajv({allErrors:true, strict:false, addUsedSchema:false,
    useDefaults:editor, validateSchema:!editor, code:{source:true}});
  formats(ajv);
  const source=standalone(ajv,ajv.compile(input))
    .replaceAll('require("ajv/dist/runtime/ucs2length").default','lengthOf')
    .replaceAll('require("ajv-formats/dist/formats").fullFormats','fullFormats');
  if (source.includes('require(')) throw Error('Review new validator dependency');
  return '(()=>{const module={exports:{}};'+source+';return module.exports;})()';
}
const inputs=[schema.properties.pageInfo,schema.properties.appConfig,SECTION_SCHEMA,PAGES_SCHEMA].map(sanitizeSchemaForRender);
const functions=inputs.map(s=>compile(s,true));
const output=`
import lengthOf from 'ajv/dist/runtime/ucs2length.js';
import {fullFormats} from 'ajv-formats/dist/formats.js';
export const compiledValidator=${compile(schema,false)};
const validators=new Map([${inputs.map((s,i)=>'['+JSON.stringify(JSON.stringify(s))+','+functions[i]+']').join(',')}]);
export const editorValidator={
  compile(schema) {
    const fn=validators.get(JSON.stringify(schema));
    if(!fn)throw Error('Schema missing from Dashy build');
    return fn;
  },
  validate(schema,value){return this.compile(schema)(value)}
};
`;
writeFileSync(new URL('../src/utils/config/validators.generated.mjs',import.meta.url),output);

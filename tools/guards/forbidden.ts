/**
 * What the extension may not do. Lint looks for it in our source, and the bundle guard looks for the same in
 * the finished builds, where the code of packages is included.
 */

export interface Forbidden {
  /** How `eslint.config.mjs` and `bundle-baseline.json` call it. */
  name: string;
  /** What to look for, as an ESLint selector. Strings and comments never match. */
  selector: string;
  message: string;
}

/** For everyday words: `button.click`, `button?.click` and `button['click']`, whether it is called or not. */
const member = (name: string): string =>
  `MemberExpression:matches([property.name='${name}'], [property.value='${name}'])`;

/** For names that can only mean one thing: also without an object, as in `fetch(address)`. */
const anywhere = (name: string): string =>
  `Identifier[name='${name}'], MemberExpression > Literal.property[value='${name}']`;

const ACTUATOR_ONLY = 'Only core/page-actions/actuator.ts may click and move the focus.';
const NO_SUBMIT = 'Nothing may submit a form.';
const NO_HTML = 'Build elements with createElement.';
const NO_NETWORK = 'The extension never uses the network.';
const NO_TEXT_AS_CODE = 'Nothing may run text as code.';

export const PAGE_ACTIONS: Forbidden[] = [
  { name: '.click(', selector: member('click'), message: ACTUATOR_ONLY },
  {
    name: '.dispatchEvent(',
    selector: anywhere('dispatchEvent'),
    message: 'Nothing may send made-up events to a page.',
  },
  { name: '.submit(', selector: member('submit'), message: NO_SUBMIT },
  { name: '.requestSubmit(', selector: anywhere('requestSubmit'), message: NO_SUBMIT },
  { name: '.focus(', selector: member('focus'), message: ACTUATOR_ONLY },
  { name: '.blur(', selector: member('blur'), message: ACTUATOR_ONLY },
  {
    name: '.value =',
    // Our own classes may set a `value` of theirs.
    selector: `AssignmentExpression > ${member('value')}[object.type!='ThisExpression'].left`,
    message: 'Nothing may change what is in a field of a page.',
  },
  { name: '.execCommand(', selector: anywhere('execCommand'), message: 'Nothing may edit page text.' },
  { name: 'innerHTML', selector: anywhere('innerHTML'), message: NO_HTML },
  { name: 'outerHTML', selector: anywhere('outerHTML'), message: NO_HTML },
  { name: 'insertAdjacentHTML', selector: anywhere('insertAdjacentHTML'), message: NO_HTML },
  { name: 'document.write', selector: `${member('write')}, ${member('writeln')}`, message: NO_HTML },
  {
    name: 'postMessage(',
    selector: anywhere('postMessage'),
    message: 'Nothing may send messages to a page.',
  },
];

const NETWORK_AND_CODE: Forbidden[] = [
  { name: 'fetch(', selector: anywhere('fetch'), message: NO_NETWORK },
  { name: 'XMLHttpRequest', selector: anywhere('XMLHttpRequest'), message: NO_NETWORK },
  { name: 'WebSocket', selector: anywhere('WebSocket'), message: NO_NETWORK },
  { name: 'EventSource', selector: anywhere('EventSource'), message: NO_NETWORK },
  { name: 'WebTransport', selector: anywhere('WebTransport'), message: NO_NETWORK },
  { name: 'sendBeacon', selector: anywhere('sendBeacon'), message: NO_NETWORK },
  { name: 'eval(', selector: anywhere('eval'), message: NO_TEXT_AS_CODE },
  { name: 'new Function(', selector: anywhere('Function'), message: NO_TEXT_AS_CODE },
  { name: 'import(', selector: 'ImportExpression', message: 'Import at the top of the file.' },
];

export const FORBIDDEN: Forbidden[] = [...PAGE_ACTIONS, ...NETWORK_AND_CODE];

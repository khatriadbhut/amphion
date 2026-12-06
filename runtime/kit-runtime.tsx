// The in-frame runtime bundle: React, ReactDOM, the kit and its icons, loaded once per frame.
// Each app version is compiled with these as globals (server/apps/compile.ts), so app bundles stay tiny.
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as ReactDOMClient from 'react-dom/client';
import * as kit from './kit/index.js';
import { icons } from './kit/icons.js';

Object.defineProperty(window, 'Amphion', { value: Object.freeze({ React, jsxRuntime, ReactDOMClient, kit, icons }), writable: false, configurable: false });

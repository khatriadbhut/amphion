“Borrow” and “avoid” below are recommendations based on the linked source and docs.

**1. Appsmith**

- **Borrow integer grid geometry:** classic defaults are **64 columns and 10px rows**. Keep this separation between logical columns and pixel row height, while retaining Amphion’s 12 columns. [Source: `WidgetConstants.tsx`](https://github.com/appsmithorg/appsmith/blob/release/app/client/src/constants/WidgetConstants.tsx#L71-L80)
- **Borrow three height modes:** fixed, content-driven, and content-driven with minimum/maximum rows. These suit charts, forms, and queues respectively. [Container docs](https://docs.appsmith.com/reference/widgets/container)
- **Borrow responsive reading order:** the separate Responsive Widgets system uses sections, up to four zones with widths in twelfths, and stacked rows. Zones stack on small screens; keyboard order follows reading order. [Responsive docs](https://docs.appsmith.com/reference/responsive-widgets)
- **Avoid surprising neighbour movement:** classic dragging can move or resize surrounding widgets. For Amphion, preview any displacement before committing it. [Designing-an-application docs source](https://github.com/appsmithorg/appsmith-docs/blob/main/website/docs/core-concepts/building-ui/designing-an-application/README.md)

**2. Budibase**

- **Borrow layout inside pieces:** containers offer freely positioned Grid or Flexbox rows/columns, including gap and wrap. Use flex layouts inside forms/cards, with the outer grid placing whole pieces. [Container docs](https://docs.budibase.com/docs/container)
- **Borrow generated CRUD compositions:** datasource-driven screens provide the basic CRUD flow; the Table with Side Panel template keeps record creation/editing beside the table. [Screens docs](https://docs.budibase.com/docs/screens), [template announcement](https://github.com/Budibase/budibase/discussions/13366)
- **Borrow distinct empty/loading treatments:** data components use skeleton loading; the component renderer distinguishes an empty screen from an empty nested container using separate placeholders. [Loading announcement](https://github.com/Budibase/budibase/discussions/9191), [source: `packages/client/src/components/Component.svelte`](https://github.com/Budibase/budibase/blob/master/packages/client/src/components/Component.svelte)
- **Avoid wrapping unrelated content in loading dependencies:** nested data providers delay their children. Scope loading to the pieces that actually need each request. [Maintainer explanation](https://github.com/Budibase/budibase/discussions/10087)

**3. ToolJet**

- **Borrow explicit canvas constants:** its source defines **43 columns, 10px rows, and 1292px default canvas width**. Centralize Amphion’s equivalent values. [Source: `appCanvasConstants.js`](https://github.com/ToolJet/ToolJet/blob/main/frontend/src/AppBuilder/AppCanvas/appCanvasConstants.js#L1-L22)
- **Borrow direct manipulation cues:** a component handle moves the widget; edges/corners resize it; grid snapping and nearby-element markers aid alignment. [Canvas docs](https://docs.tooljet.com/docs/app-builder/building-ui/canvas/)
- **Borrow draft/saved/released distinctions:** drafts remain editable; saved versions are fixed checkpoints; the version menu labels Draft and Released. [Version-control docs](https://docs.tooljet.ai/docs/development-lifecycle/release/version-control/)
- **Borrow version-aware preview:** preview opens the selected version/environment, with desktop/mobile controls; runtime switches to mobile below **600px**. [Canvas docs](https://docs.tooljet.com/docs/app-builder/building-ui/canvas/)
- **Avoid irreversible layout switches:** disabling mobile auto-layout cannot be reversed and stops desktop changes propagating. Amphion should offer a reversible override/reset. [Canvas docs](https://docs.tooljet.com/docs/app-builder/building-ui/canvas/)

**4. Refine**

- **Borrow resource/action templates:** Inferencer generates separate List, Show, Create, and Edit views from data-provider responses. Make these reusable compositions of Amphion pieces. [Inferencer docs](https://refine.dev/core/docs/packages/inferencer/)
- **Borrow semantic field inference with overrides:** distinguish dates, booleans, images, relations, etc.; `fieldTransformer` can change types/accessors or omit fields. [Inference rules](https://refine.dev/core/docs/packages/inferencer/#how-the-fields-are-inferred), [override docs](https://refine.dev/core/docs/packages/inferencer/#modifying-the-inferred-fields)
- **Borrow consistent CRUD anatomy:** lists use stable record IDs and row-level Show/Edit actions; edits use vertical labels, validation, relationship selectors, and a connected Save button. [Source: `posts/list.tsx`](https://github.com/refinedev/refine/blob/main/examples/import-export-antd/src/pages/posts/list.tsx), [source: `posts/edit.tsx`](https://github.com/refinedev/refine/blob/main/examples/import-export-antd/src/pages/posts/edit.tsx)
- **Avoid shipping the live Inferencer:** its docs explicitly position it as development scaffolding, not production UI. Publish a validated result instead. [Production guidance](https://refine.dev/core/docs/packages/inferencer/)

**5. bolt.diy**

- **Borrow chat beside a collapsible workbench:** chat can disappear so the workbench fills the width; workbench views include Code, Diff, and Preview. Amphion could substitute Pieces, Changes, and Preview. [Source: `BaseChat.module.scss`](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/chat/BaseChat.module.scss), [source: `Workbench.client.tsx`](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/workbench/Workbench.client.tsx)
- **Borrow artifact progress cards:** expandable action lists distinguish pending, running, complete, failed, and aborted, with creation/restoration summaries. [Source: `chat/Artifact.tsx`](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/chat/Artifact.tsx)
- **Borrow message-level recovery:** assistant messages expose “Revert to this message” and “Fork chat from this message.” [Source: `AssistantMessage.tsx`](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/chat/AssistantMessage.tsx#L167-L185)
- **Avoid shell-command progress as the default staff experience:** translate file/shell actions into meaningful steps such as “Building approval queue.” [Existing action rendering](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/chat/Artifact.tsx)

**6. W&B OpenUI**

- **Borrow contextual iteration:** preview annotations feed comments and annotated HTML into generation; an “Iterate on this UI” control offers selectable refinement dimensions. [Source: `HtmlAnnotator.tsx`](https://github.com/wandb/openui/blob/main/frontend/src/components/HtmlAnnotator.tsx)
- **Borrow visual version history:** each selectable version shows its prompt, version number, and miniature rendered preview; the current version is highlighted. [Source: `VersionPreview.tsx`](https://github.com/wandb/openui/blob/main/frontend/src/components/VersionPreview.tsx#L99-L138)
- **Borrow device preview controls:** desktop/tablet/mobile views accompany the rendered UI and optional code viewer. [Source: `HtmlAnnotator.tsx`](https://github.com/wandb/openui/blob/main/frontend/src/components/HtmlAnnotator.tsx)
- **Avoid its permissive sandbox settings for Amphion:** its iframe allows scripts, forms, popups, and modals. Keep Amphion’s sealed-preview policy explicit. [Iframe configuration](https://github.com/wandb/openui/blob/main/frontend/src/components/HtmlAnnotator.tsx#L337-L355)

**7. react-grid-layout**

- **Borrow separate compaction/collision controls:** `noCompactor` preserves gaps; `preventCollision` blocks occupied destinations instead of pushing neighbours. Combine them for predictable manual placement. [README](https://github.com/react-grid-layout/react-grid-layout/blob/master/README.md#compactor), [source: `src/core/compactors.ts`](https://github.com/react-grid-layout/react-grid-layout/blob/master/src/core/compactors.ts)
- **Borrow saved breakpoint layouts:** defaults pair widths **1200/996/768/480/0px** with **12/10/6/4/2 columns**. Amphion can choose fewer breakpoints while retaining independent layouts. [Responsive API](https://github.com/react-grid-layout/react-grid-layout/blob/master/README.md#responsivegridlayout-props)
- **Borrow constrained resizing:** per-item minimum/maximum dimensions and eight handle directions; default stylesheet handles occupy **20×20px**. [Layout-item API](https://github.com/react-grid-layout/react-grid-layout/blob/master/README.md#layout-item), [source: `css/styles.css`](https://github.com/react-grid-layout/react-grid-layout/blob/master/css/styles.css#L42-L60)
- **Avoid assuming keyboard accessibility is supplied:** `GridItem` wraps pointer-driven drag/resize components without keyboard movement handlers. Add focusable Move/Resize controls. [Source: `GridItem.tsx`](https://github.com/react-grid-layout/react-grid-layout/blob/master/src/react/components/GridItem.tsx#L827-L886)

**8. gridstack.js**

- **Borrow useful defaults selectively:** **12 columns, 10px margins**, southeast resizing, and resize handles shown on mobile. [Source: `src/types.ts`](https://github.com/gridstack/gridstack.js/blob/master/src/types.ts#L11-L29)
- **Borrow order-preserving reflow:** `list` maintains sequential order; `compact` may move smaller pieces ahead to fill gaps. Prefer `list` for generated reading order. [Layout modes](https://github.com/gridstack/gridstack.js/blob/master/src/types.ts#L40-L76)
- **Borrow container-based responsiveness:** breakpoints can follow grid width, and the engine caches layouts when column counts change. [Responsive options](https://github.com/gridstack/gridstack.js/blob/master/src/types.ts#L150-L179), [engine source](https://github.com/gridstack/gridstack.js/blob/master/src/gridstack-engine.ts#L38-L46)
- **Borrow Escape-to-cancel**, while supplying separate keyboard movement controls. Its drag keyboard handler provides Escape and rotation. [Source: `dd-draggable.ts`](https://github.com/gridstack/gridstack.js/blob/master/src/dd-draggable.ts#L465-L495)
- **Avoid equating `float` with no-push:** it removes upward gravity but still pushes colliding widgets. [Mode definitions](https://github.com/gridstack/gridstack.js/blob/master/src/types.ts#L64-L76)

**For Amphion — proposed choices**

**(a) Generated apps’ grid and pieces**

- Keep 12 columns; trial **10px vertical snapping**, bounded content heights, and size presets backed by piece-specific minimums. [Appsmith constants](https://github.com/appsmithorg/appsmith/blob/release/app/client/src/constants/WidgetConstants.tsx), [height modes](https://docs.appsmith.com/reference/widgets/container)
- Preserve reading order separately from coordinates; stack mobile pieces in that order. After manual edits, preserve gaps and block collisions. [Responsive ordering](https://docs.appsmith.com/reference/responsive-widgets), [RGL controls](https://github.com/react-grid-layout/react-grid-layout/blob/master/README.md#compactor)
- Generate CRUD compositions with local loading/empty states and keyboard Move/Resize controls. [Budibase pattern](https://github.com/Budibase/budibase/discussions/13366), [Refine patterns](https://github.com/refinedev/refine/blob/main/examples/import-export-antd/src/pages/posts/edit.tsx), [keyboard gap](https://github.com/react-grid-layout/react-grid-layout/blob/master/src/react/components/GridItem.tsx)

**(b) Builder**

- Pair chat with preview; show named generation steps and a concise Changes view. [Workbench](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/workbench/Workbench.client.tsx), [progress cards](https://github.com/stackblitz-labs/bolt.diy/blob/main/app/components/chat/Artifact.tsx)
- Store each chat result as a snapshot with prompt and thumbnail; restore by creating another version. Make Publish select an immutable snapshot. [Visual history](https://github.com/wandb/openui/blob/main/frontend/src/components/VersionPreview.tsx), [saved-version model](https://docs.tooljet.ai/docs/development-lifecycle/release/version-control/)
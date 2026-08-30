# LibTV Canvas Evidence

This directory preserves desktop UI evidence captured from the LibTV canvas for the Zhiying canvas UX redesign.

- Source: https://www.liblib.tv/canvas?guideSource=home-feature-grid&spaceId=6913007&projectId=530090db93354be6a4f67895f8340d1c
- Capture date: 2026-08-30
- Viewport: 1440 x 900
- Capture surface: logged-in Chrome session, desktop canvas
- Purpose: interaction and layout reference only; these files are not product assets or implementation screenshots

## Captures

| File | State | Evidence to preserve |
| --- | --- | --- |
| `01-empty-canvas.png` | Empty canvas | Dark dotted canvas, project and canvas switchers, top-right Agent entry, center creation shortcuts, bottom canvas toolbar |
| `02-add-node-menu.png` | Add-node menu | Existing node families, legacy entries, secondary resource menu, badges and menu hierarchy |
| `03-text-node-default.png` | Text node | Inline prompt editor, quick actions, model selector and node action controls |
| `04-image-node-default.png` | Image node | Result preview area, image quick actions, model and output settings, advanced settings entry |
| `05-video-node-default.png` | Video node | Video preview area, generation modes, prompt entry, output settings and advanced toggles |
| `06-audio-node-default.png` | Audio node | Audio preview area, prompt entry, model/output selectors and voice controls |
| `07-smart-clip-node-empty.png` | Smart clip without input | Explicit empty dependency state, clip intent shortcuts and disabled submit state |
| `08-director-node-default.png` | Director node | Director preview state and entry action |
| `09-director-studio-overlay.png` | 3D director studio | Scene tree, viewport, camera framing, transform inspector, timeline/composer controls |
| `10-agent-panel-new-chat.png` | Agent new chat | Right-side panel, loaded skills, contextual node chip, attachment/model/mode controls |
| `11-agent-model-picker.png` | Agent model picker | Image/video tabs and model catalog presentation |
| `12-agent-settings.png` | Agent settings | Collaboration controls, generation permission, budget threshold and notification settings |

## Capture notes

- The canvas uses node-local generation controls rather than a fixed bottom composer as the primary authoring surface.
- The node menu currently exposes more entries than Zhiying's approved v1 creation menu. Legacy entries are evidence only and must not be copied blindly.
- The director studio is a separate focused workspace opened from the director node. Its scene tree and inspector are not a reason to add character or scene nodes to Zhiying's creation menu.
- Model selection is a separate popover. Zhiying must keep official models and user-owned models visibly distinct and route execution through the backend `ai4j` boundary.

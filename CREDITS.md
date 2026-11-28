# Credits: third-party assets used by the Agents Office

Nothing below is stored on disk or installed with npm. Every file is loaded at runtime by the browser from a pinned URL.

## Code

| Asset | Pinned URL | License |
|---|---|---|
| three.js 0.160.0 (core) | https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js | MIT |
| three.js 0.160.0 addons: OrbitControls, CSS2DRenderer, RoundedBoxGeometry, RoomEnvironment, GLTFLoader, FBXLoader, RGBELoader, EffectComposer, RenderPass, GTAOPass, OutputPass, BufferGeometryUtils | https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/ | MIT |

## Fonts

| Asset | URL | License |
|---|---|---|
| IBM Plex Sans Arabic (400, 500, 600, 700) | https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap | SIL Open Font License 1.1 |

## 3D people and animations: Microsoft Rocketbox

Repository: https://github.com/microsoft/Microsoft-Rocketbox, pinned to commit `0943055db6ec570bcef9f2c8b41c9e5467c808f9`.
License: MIT (Copyright (c) Microsoft Corporation).
Base URL: `https://cdn.jsdelivr.net/gh/microsoft/Microsoft-Rocketbox@0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/`

Avatars (`Avatars/<folder>/Export/<name>.fbx` and `Avatars/<folder>/Textures/*_color.tga`):

| Who | Avatar folder |
|---|---|
| The owner (you) | Professions/Business_Male_01 |
| Executive Manager (`manager`) | Professions/Business_Male_07 (fallback Professions/Business_Male_02) |
| Planner (`architect`) | Professions/Business_Male_04 |
| Builders 1 to 5, in config order | Professions/Business_Male_05, Adults/Male_Adult_20, Adults/Male_Adult_14, Adults/Male_Adult_11, Professions/Business_Male_06 |
| Tester (`tester`) | Adults/Male_Adult_13 |
| Judge (`arbiter`) | Adults/Male_Adult_19 |

Animation clips (`Animations/<path>.max.fbx`):

- all_animations_max_motextr_xy/m_walk_slow_01
- all_animations_max_motextr_xy/m_walk_neutral_02
- all_animations_max_motextr_xy/m_walk_fast_02
- all_animations_max_motextr_static/m_idle_breathe_01
- all_animations_max_motextr_static/m_sit_chair_breathe_01
- all_animations_max_motextr_static/m_sit_table_breathe_01
- all_animations_max_motextr_static/m_sit_table_gestic_thoughtful

## Poly Haven (CC0, public domain)

Base URL: `https://dl.polyhaven.org/file/ph-assets/`. Every file is a fixed 1k file URL.

| Kind | Asset id | URL pattern |
|---|---|---|
| HDRI | small_empty_room_3 | HDRIs/hdr/1k/small_empty_room_3_1k.hdr |
| Texture | laminate_floor_02 | Textures/jpg/1k/laminate_floor_02/laminate_floor_02_<map>_1k.jpg |
| Texture | concrete_floor_worn_001 | Textures/jpg/1k/concrete_floor_worn_001/... |
| Texture | herringbone_parquet | Textures/jpg/1k/herringbone_parquet/... |
| Texture | poly_wool_herringbone | Textures/jpg/1k/poly_wool_herringbone/... |
| Texture | oak_veneer_01 | Textures/jpg/1k/oak_veneer_01/... |
| Texture | black_walnut_veneer_01 | Textures/jpg/1k/black_walnut_veneer_01/... |
| Model | potted_plant_02 | Models/gltf/1k/potted_plant_02/potted_plant_02_1k.gltf (textures from Models/jpg/1k/potted_plant_02/) |
| Model | potted_plant_04 | Models/gltf/1k/potted_plant_04/potted_plant_04_1k.gltf |
| Model | coffee_table_round_01 | Models/gltf/1k/coffee_table_round_01/coffee_table_round_01_1k.gltf |
| Model | mid_century_lounge_chair | Models/gltf/1k/mid_century_lounge_chair/mid_century_lounge_chair_1k.gltf |
| Model | wall_clock | Models/gltf/1k/wall_clock/wall_clock_1k.gltf |
| Model | modern_arm_chair_01 (guest chairs in the manager's office) | Models/gltf/1k/modern_arm_chair_01/modern_arm_chair_01_1k.gltf |

## Made in code (no third-party asset)

Desks, the executive desk, the boardroom table, task, meeting and executive chairs, the credenza, sofa, coffee counter, glass partitions, outer walls with windows, bookshelf, server rack, the scales, the whiteboard, the TV, the name card, contact shadows and every canvas texture (screens, keyboard, board, TV, signs).

The logo files in `office/assets/` are neutral placeholders; put your own project logos in `office.config.json` "logos".

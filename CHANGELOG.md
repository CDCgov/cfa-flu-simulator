# Changelog

## [1.0.0] - 2026-12-11

### Features

- Initial framework
- *(model)* Port wasm_dynode SEIR model
- *(ui)* Parameter editor sidebar with mitigation toggles
- *(ui)* Simulation charts with tooltips and mitigation regions
- *(ui)* Summary tables, on-this-page rail, CDC theme
- *(ui)* Use Hint component for parameter tooltips
- *(ui)* Detection section with probability-of-detection charts
- *(ui)* Per-series scaled tooltip values across charts
- Add PDF report download button
- Add detection threshold annotations to probability chart
- Add privacy policy link to sidebar footer (#43)
- Add percent prevented column to summary tables (#46)
- Show only tested cases in symptomatic cases tested chart (#50)
- Add parameters menu with JSON import/export and tidy sidebar spacing (#71)
- Render two-dose vaccine effectiveness as two-handle sliders (#72)
- Snapshot tests (#54)
- Split seeded infections across E and I (#55)
- Show VE_SP (#98)
- Default theme with IBM Plex, larger chart text, bump cfasim-ui to 0.8.12
- Tabbed results, detection chart explanations, fix testing slider scale
- Remove probability of detection
- Chart gridlines, taller small charts, age group subtitle
- Upgrade cfasim-ui to 0.9.0 and restyle chart sections and grid
- Use cdc theme primary colour and sidebar background
- \[**breaking**\] Remove TTIQ (#119)
- Move parameter actions into the sidebar header
- Add a model description tab rendered from docs/model.md
- Show y axis label on every age group chart
- Show all age-specific outcomes (#151)
- Add population and viral characteristics presets (#159)
- Link to tabs and model description sections via url hash (#160)
- Add about this app section (#165)
- Social contact presets (#174)
- Add low/typical/high bands to vaccine effectiveness sliders
- Population preset sets vax admin defaults (#200)
- Check one preset is empty (#201)
- Autogenerate parameters table (#202)

### Bug Fixes

- Use window for tooltip clamp
- Avoid float-rounding panic in vaccine_rates_by_dose
- Surface real panic message instead of free() borrow error
- Set minimum population size to 1
- Correct inverted VE_P in vaccinated antiviral term (#31)
- Label age group toggle "All Ages" (#68)
- Percents, not proportions (#76)
- Move All Ages toggle to the field header (#80)
- Can send snapshot to stdout (#95)
- Visual fixture diff (#96)
- Silence next-solver warning and move float_eq to dev-dependencies
- Match Parameters type to renamed severity fields
- Default severities and citations
- Use "intervention" wording and rename community to contact-pattern
- Webtext updates
- Block dose-2 delays below ramp-up with a disabled range (#122)
- Remove "editable" parameters (#120)
- Remove VE_I from frontend UI (#121)
- *(deps)* Upgrade vitepress to 2.0 alpha and bump outdated deps
- Clarify contact rate changes
- *(deps)* Bump cfasim-ui to 0.14.1
- Lay out report charts at a fixed print size
- Per-age severities are sliders
- *(deps)* Bump cfasim-ui to 0.15.4 and drop local print CSS
- Export chart csv values in units of 1
- *(deps)* Bump cfasim-ui to 0.15.7 for csv legend headers
- "changes in social contact"
- Initially infected is proportion, not number (#167)
- Shade vaccination campaign, not protection (#173)
- "vaccine doses administered" not "vaccines admin'ed" (#193)
- Order of infection, illness, hosp, death (#194)
- VE_P is eff.
  vs. progression (#195)
- More robust summary rounding (#207)
- Update parameters and citations (#204)
- Max avail doses is doses x population (#214)

### Performance

- *(ui)* Throttle runs, free wasm, shallowRef result, reuse params buffer

### Refactor

- *(ui)* Container queries + ChartPanel extraction
- Drive PDF params from ui-params.toml sections
- Flatten Parameters and add URL param sync
- Days as parameter (#92)
- Single test fixture (#93)
- \[**breaking**\] Use conditional probabilities (#104)
- Ui-params.toml has front-end defaults (#117)
- Call it ODEModel, not dynode model (#168)
- Consolidate presets (#175)
- BTM link is config-driven (#181)

### Documentation

- Port docs from dynode-web and introduce vitepress (#24)
- Correct inverted vaccination block duration (#32)
- Correct hospitalization equations and clarify IHR/IFR in model.md (#29)
- Correct death equations in model.md (#30)
- Textual updates (#58)
- Verification (#53)
- Sympto & asympto are equally infectious (#115)
- Clarify contact and transmission
- Text review 2026-11-09 (#140)
- Model doc cleanup (#172)

### Other

- Adjust name of reset button

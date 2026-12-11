#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Regenerate the "Parameter values" section of docs/model.md.

Everything after the `## Parameter values` heading is rewritten from
src/config/ui-params.toml (labels, defaults, ranges, tooltips, citations)
and src/config/presets.toml. Cards follow ui-params.toml order. A preset
group is listed just before the first parameter it sets, and a parameter
set by a preset shows the preset values in place of a default.

A bound that follows other parameters (`max_from`) is written out with
their labels. A parameter may declare references, rendered as a list of links:

    citations = [{ text = "Qualls et al. (2017)", url = "https://..." }]

Run `plz parameters_table`, which also formats the result.
"""

import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HEADING = "\n## Parameter values\n"

SECTIONS = {
    "scenario": "Population and influenza characteristics",
    "vaccine": "Vaccination",
    "antivirals": "Antiviral treatment",
    "community": "Changes in social contact",
}

# Population presets have no card of their own: their values are listed on
# the card of each parameter they set.
PRESET_TITLES = {
    "viral": "Pandemic severity presets",
    "community": "Contact pattern presets",
}


def format_number(value: float, kind: str) -> str:
    if kind == "percent":
        return f"{round(value * 100, 4):g}%"
    return f"{value:,}"


def format_value(field: dict, value, labels: dict) -> str:
    kind = field.get("type", "float")
    if kind == "select":
        return next(o["label"] for o in field["options"] if o["value"] == value)
    if not isinstance(value, list):
        return format_number(value, kind)
    names = labels["matrix"] if field.get("matrix") else labels["groups"]
    return "; ".join(
        f"{name}: {format_number(item, kind)}"
        for name, item in zip(names, value)
        if name is not None
    )


def derived_max(derived: dict, fields: dict) -> str:
    """A `max_from` bound in words: (param - minus) * times / divided_by."""
    text = f"*{fields[derived['param']]['label']}*"
    if "minus" in derived:
        text += f" − *{fields[derived['minus']]['label']}*"
    if "times" in derived:
        if "minus" in derived:
            text = f"({text})"
        text += f" × *{fields[derived['times']]['label']}*"
    if "divided_by" in derived:
        if "minus" in derived or "times" in derived:
            text = f"({text})"
        text += f" ÷ {derived['divided_by']:,}"
    return text


def format_range(field: dict, bands: list[dict] | None, fields: dict) -> str:
    kind = field.get("type", "float")
    if kind == "select":
        return ", ".join(option["label"] for option in field["options"])
    low, high = field.get("min"), field.get("max")
    if "max_from" in field:
        upper = derived_max(field["max_from"], fields)
        return f"≤ {upper}" if low is None else f"{format_number(low, kind)} to {upper}"
    if low is None and high is None:
        return ""
    if high is None:
        return f"≥ {format_number(low, kind)}"
    if low is None:
        return f"≤ {format_number(high, kind)}"
    if bands:
        # The last band has no `to`: it runs to the field's max.
        edges = [low, *(band["to"] for band in bands[:-1]), high]
        return "; ".join(
            f"{band['label']}: {'>' if index else ''}{format_number(start, kind)}"
            f" to {format_number(end, kind)}"
            for index, (band, start, end) in enumerate(zip(bands, edges, edges[1:]))
        )
    separator = " to " if low < 0 else "–"
    return f"{format_number(low, kind)}{separator}{format_number(high, kind)}"


def card_title(field: dict) -> str:
    if field.get("show_when_doses_2"):
        return f"{field['label']} (two-dose schedule only)"
    return field["label"]


def preset_keys(choices: dict, fields: dict) -> list[str]:
    """The fields any preset of a group sets, in ui-params.toml order."""
    return [
        key
        for key in fields
        if any(key in preset.get("params", {}) for preset in choices.values())
    ]


def preset_value(preset: dict, key: str, fields: dict):
    """A preset's value for a field, which is the default when left out."""
    return preset.get("params", {}).get(key, fields[key]["default"])


def default_marker(preset: dict, keys: list[str], fields: dict) -> str:
    is_default = all(
        preset_value(preset, key, fields) == fields[key]["default"] for key in keys
    )
    return " (default)" if is_default else ""


def preset_card(title: str, choices: dict, fields: dict, labels: dict) -> list[str]:
    keys = preset_keys(choices, fields)
    lines = [f"#### {title}", ""]
    for preset in choices.values():
        name = preset["label"] + default_marker(preset, keys, fields)
        values = [
            format_value(fields[key], preset_value(preset, key, fields), labels)
            for key in keys
        ]
        if len(keys) == 1:
            lines.append(f"- **{name}:** {values[0]}")
            continue
        lines += [f"##### {name}", ""]
        for key, value in zip(keys, values):
            lines.append(f"- **{card_title(fields[key])}:** {value}")
        lines.append("")
    if len(keys) == 1:
        lines.append("")
    return lines


def population_presets_line(key: str, choices: dict, fields: dict, labels: dict) -> str:
    """One parameter's value under each population preset."""
    values = []
    for preset in choices.values():
        value = format_value(fields[key], preset_value(preset, key, fields), labels)
        # The population's own values need no label: they are the presets.
        name = "" if key == "population" else f"{preset['label']}: "
        values.append(name + value + default_marker(preset, [key], fields))
    title = "Presets" if key == "population" else "Population presets"
    return f"- **{title}:** {'; '.join(values)}"


def build(config: dict, presets: dict) -> str:
    fields = {key: table for key, table in config.items() if "section" in table}

    groups = config["population_fraction_labels"]["default"]
    singular_names = {"Children": "child", "Adults": "adult"}
    singular = [singular_names.get(group, group.lower()) for group in groups]
    # community_effectiveness is a flattened symmetric matrix: the lower
    # triangle repeats the upper one and is left out (None).
    matrix = [
        f"{row.capitalize()}–{column}" if i <= j else None
        for i, row in enumerate(singular)
        for j, column in enumerate(singular)
    ]
    labels = {"groups": groups, "matrix": matrix}

    group_of = {
        key: group
        for group, choices in presets.items()
        for key in preset_keys(choices, fields)
    }
    # A paired slider's bands also describe its second-dose field.
    bands = {}
    for key, field in fields.items():
        if "bands" in field:
            bands[key] = field["bands"]
            if "range_with" in field:
                bands[field["range_with"]] = field["bands"]

    lines: list[str] = []
    for section, title in SECTIONS.items():
        lines += [f"### {title}", ""]
        shown = set()
        for key, field in fields.items():
            if field["section"] != section:
                continue
            group = group_of.get(key)
            if group in PRESET_TITLES and group not in shown:
                shown.add(group)
                lines += preset_card(PRESET_TITLES[group], presets[group], fields, labels)

            lines += [f"#### {card_title(field)}", ""]
            if group == "population":
                lines.append(population_presets_line(key, presets[group], fields, labels))
            elif group is None:
                default = format_value(field, field["default"], labels)
                lines.append(f"- **Default:** {default}")
            range_text = format_range(field, bands.get(key), fields)
            if range_text:
                lines.append(f"- **Range:** {range_text}")
            if "tooltip" in field:
                lines.append(f"- **Description:** {field['tooltip']}")
            if "citations" in field:
                links = ", ".join(f"[{c['text']}]({c['url']})" for c in field["citations"])
                lines.append(f"- **References:** {links}")
            lines.append("")
    return "\n".join(lines)


def main() -> None:
    config = tomllib.loads((ROOT / "src/config/ui-params.toml").read_text("utf-8"))
    presets = tomllib.loads((ROOT / "src/config/presets.toml").read_text("utf-8"))
    path = ROOT / "docs/model.md"
    before, heading, _ = path.read_text("utf-8").partition(HEADING)
    if not heading:
        raise SystemExit(f"{path}: no '## Parameter values' heading")
    path.write_text(before + heading + "\n" + build(config, presets), "utf-8")


if __name__ == "__main__":
    main()

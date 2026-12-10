#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Print Markdown parameter cards from ui-params.toml and presets.toml.

Defaults, ranges, descriptions (`tooltip`), and references come from
src/config/ui-params.toml. Each parameter may declare references as

    citations = [{ text = "Qualls et al. (2017)", url = "https://..." }]

which are rendered as a comma-separated list of Markdown links.

Each `section` gets a heading and cards in ui-params.toml order. A preset
group appears at the first parameter it controls, followed by separate
parameter cards in their configured order.
A preset's unspecified parameters take the ui-params default; a preset
matching all defaults is marked "(default)".

Named slider bands are shown in the range. Bands on a paired slider
also apply to its second-dose field.

Run from the repository root:

    uv run scripts/params_table.py > /tmp/params.md
    uv run scripts/params_table.py docs/model.md

When a file is supplied, everything after its unique `## Parameter values`
heading is replaced, through the end of the file.
"""

from __future__ import annotations

import argparse
import io
import re
import sys
import tomllib
from pathlib import Path

SECTIONS = {
    "scenario": "Population and influenza characteristics",
    "vaccine": "Vaccination",
    "antivirals": "Antiviral treatment",
    "community": "Changes in social contact",
}

PRESET_GROUPS = {
    "population": "Population size",
    "viral": "Pandemic severity",
    "community": "Contact pattern",
}

def number(x: float) -> str:
    return f"{x:,}"


def fmt(x: float, kind: str) -> str:
    if kind == "percent":
        return f"{round(x * 100, 4):g}%"
    return number(x)


def labelled(values: list, kind: str, labels: list[str | None]) -> str:
    return "<br>".join(
        f"{lab}: {fmt(v, kind)}" for lab, v in zip(labels, values) if lab is not None
    )


def default_cell(field: dict, labels: dict[str, list[str | None]]) -> str:
    kind = field.get("type", "float")
    default = field["default"]
    if kind == "select":
        return next(o["label"] for o in field["options"] if o["value"] == default)
    if field.get("matrix"):
        return labelled(default, kind, labels["matrix"])
    if isinstance(default, list):
        return labelled(default, kind, labels["groups"])
    return fmt(default, kind)


def range_cell(field: dict, band_field: dict | None = None) -> str:
    kind = field.get("type", "float")
    if kind == "select":
        return ", ".join(o["label"] for o in field["options"])
    lo, hi = field.get("min"), field.get("max")
    source = band_field if band_field is not None else field
    if source.get("bands") and (lo is None or hi is None):
        raise ValueError(f"Band bounds missing for {field['label']}")
    if lo is None:
        return "" if hi is None else f"≤ {fmt(hi, kind)}"
    if hi is None:
        return f"≥ {fmt(lo, kind)}"
    sep = " to " if lo < 0 else "–"
    result = f"{fmt(lo, kind)}{sep}{fmt(hi, kind)}"
    start = lo
    band_ranges = []
    fully_labelled = True
    for band in source.get("bands", []):
        end = min(hi, band.get("to", hi))
        if end <= start:
            continue
        if band.get("label"):
            lower = fmt(start, kind)
            band_ranges.append(f"{band['label']}: {lower} to {fmt(end, kind)}")
        else:
            fully_labelled = False
        start = end
    if not band_ranges or not fully_labelled or start < hi:
        band_ranges.insert(0, result)
    return "; ".join(band_ranges)


def citations_cell(field: dict) -> str:
    return ", ".join(f"[{c['text']}]({c['url']})" for c in field.get("citations", []))


def param_name(field: dict) -> str:
    if field.get("show_when_doses_2"):
        return f"{field['label']} (two-dose schedule only)"
    return field["label"]


def resolved(preset: dict, key: str, config: dict):
    """A preset's value for `key`, falling back to the ui-params default."""
    return preset.get("params", {}).get(key, config[key]["default"])


def default_preset(group: dict, keys: list[str], config: dict) -> str | None:
    """The preset whose values all equal the ui-params defaults, if any."""
    for pid, preset in group.items():
        if all(resolved(preset, k, config) == config[k]["default"] for k in keys):
            return pid
    return None


def parameter_details(field: dict, band_field: dict | None = None) -> list[str]:
    lines = []
    ranges = range_cell(field, band_field)
    if ranges:
        lines.append(f"- **Range:** {ranges}")
    if field.get("tooltip"):
        lines.append(f"- **Description:** {field['tooltip']}")
    references = citations_cell(field)
    if references:
        lines.append(f"- **References:** {references}")
    return lines


def preset_cards(
    group: str,
    presets: dict,
    config: dict,
    labels: dict[str, list[str | None]],
    level: int,
    band_sources: dict,
) -> list[str]:
    preset_keys = {k for p in presets.values() for k in p.get("params", {})}
    keys = [k for k in config if k in preset_keys]
    default_id = default_preset(presets, keys, config)
    if group == "population":
        if keys != ["population"]:
            raise ValueError("Population presets must control only population")
        field = config["population"]
        choices = []
        for pid, preset in presets.items():
            value = default_cell(
                {**field, "default": resolved(preset, "population", config)}, labels
            )
            choices.append(value + (" (default)" if pid == default_id else ""))
        return [
            f"{'#' * level} {param_name(field)}",
            "",
            f"- **Presets:** {'; '.join(choices)}",
            *parameter_details(field, band_sources.get("population")),
            "",
        ]
    title = PRESET_GROUPS.get(group, group.capitalize())
    out = [f"{'#' * level} {title} presets", ""]
    if group == "community":
        if keys != ["community_effectiveness"]:
            raise ValueError("Community presets must control only community_effectiveness")
        field = config["community_effectiveness"]
        for pid, preset in presets.items():
            name = preset["label"] + (" (default)" if pid == default_id else "")
            value = default_cell(
                {**field, "default": resolved(preset, "community_effectiveness", config)},
                labels,
            ).replace("<br>", "; ")
            out.append(f"- **{name}:** {value}")
        return [*out, ""]
    for pid, preset in presets.items():
        name = preset["label"] + (" (default)" if pid == default_id else "")
        out += [f"{'#' * (level + 1)} {name}", ""]
        for k in keys:
            f = config[k]
            value = default_cell({**f, "default": resolved(preset, k, config)}, labels)
            out.append(f"- **{param_name(f)}:** {value.replace('<br>', '; ')}")
        out.append("")
    return out


def build_tables(config: dict, presets: dict, level: int = 3) -> str:
    groups = config["population_fraction_labels"]["default"]
    singular = {"Children": "child", "Adults": "adult"}
    names = [singular.get(g, g.lower()) for g in groups]
    # community_effectiveness is a flattened, symmetric group-by-group matrix;
    # the lower triangle duplicates the upper one and is dropped (None)
    matrix = [
        f"{a.capitalize()}–{b}" if i <= j else None
        for i, a in enumerate(names)
        for j, b in enumerate(names)
    ]
    labels: dict[str, list[str | None]] = {"groups": groups, "matrix": matrix}

    fields = {
        k: v
        for k, v in config.items()
        if isinstance(v, dict) and "label" in v and "section" in v
    }
    preset_groups = {}
    for group, choices in presets.items():
        keys = {k for choice in choices.values() for k in choice.get("params", {})}
        for key in keys:
            if key not in fields:
                raise ValueError(f'Preset group "{group}" references unknown field "{key}"')
            if key in preset_groups:
                raise ValueError(f'Field "{key}" belongs to multiple preset groups')
            preset_groups[key] = group
        if len({fields[key]["section"] for key in keys}) > 1:
            raise ValueError(f'Preset group "{group}" spans multiple sections')
    band_sources = {
        f["range_with"]: f
        for f in fields.values()
        if f.get("range_with") and f.get("bands")
    }

    out: list[str] = []
    for section, title in SECTIONS.items():
        section_fields = [
            (k, f)
            for k, f in fields.items()
            if f["section"] == section
        ]
        if not section_fields:
            continue
        out += [f"{'#' * level} {title}", ""]
        emitted_groups = set()
        for k, f in section_fields:
            if k in preset_groups:
                group = preset_groups[k]
                if group not in emitted_groups:
                    out += preset_cards(
                        group, presets[group], fields, labels, level + 1, band_sources
                    )
                    emitted_groups.add(group)
                if group != "population":
                    out += [
                        f"{'#' * (level + 1)} {param_name(f)}",
                        "",
                        *parameter_details(f, band_sources.get(k)),
                        "",
                    ]
                continue
            value = default_cell(f, labels).replace("<br>", "; ")
            out += [
                f"{'#' * (level + 1)} {param_name(f)}",
                "",
                f"- **Default:** {value}",
                *parameter_details(f, band_sources.get(k)),
                "",
            ]
    return "\n".join(out).rstrip()


def update_file(path: Path, text: str) -> None:
    with path.open(encoding="utf-8", newline="") as file:
        contents = file.read()

    lines = contents.splitlines(keepends=True)
    matches = []
    fence_char = ""
    fence_length = 0
    for i, line in enumerate(lines):
        fence = re.match(r"^ {0,3}(`{3,}|~{3,})([^\r\n]*)", line)
        if fence_char:
            if (
                fence
                and fence.group(1)[0] == fence_char
                and len(fence.group(1)) >= fence_length
                and not fence.group(2).strip()
            ):
                fence_char = ""
            continue
        if fence:
            fence_char = fence.group(1)[0]
            fence_length = len(fence.group(1))
        elif re.fullmatch(r"##[ \t]+Parameter values[ \t]*(?:\r?\n)?", line):
            matches.append(i)

    if len(matches) != 1:
        raise ValueError(f"{path}: expected exactly one ## Parameter values heading")

    index = matches[0]
    newline = "\r\n" if lines[index].endswith("\r\n") else "\n"
    prefix = "".join(lines[: index + 1])
    if not prefix.endswith("\n"):
        prefix += newline
    with path.open("w", encoding="utf-8", newline="") as file:
        file.write(prefix + newline + text.replace("\n", newline))


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--params", type=Path, default=root / "src/config/ui-params.toml"
    )
    parser.add_argument(
        "--presets", type=Path, default=root / "src/config/presets.toml"
    )
    parser.add_argument("--level", type=int, default=3, help="section heading level")
    parser.add_argument(
        "file",
        nargs="?",
        type=Path,
        help="replace everything after the ## Parameter values heading in this file",
    )
    args = parser.parse_args()

    with args.params.open("rb") as f:
        config = tomllib.load(f)
    with args.presets.open("rb") as f:
        presets = tomllib.load(f)
    text = build_tables(config, presets, args.level) + "\n"
    if args.file:
        update_file(args.file, text)
    else:
        if not isinstance(sys.stdout, io.TextIOWrapper):
            raise RuntimeError("Cannot configure stdout encoding as UTF-8")
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stdout.write(text)


if __name__ == "__main__":
    main()

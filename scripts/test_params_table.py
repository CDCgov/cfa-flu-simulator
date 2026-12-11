"""Tests for params_table.py. Run with `plz test:scripts`.

The checks against the real config assert structure only, so rewording a
label or changing a value does not need a matching edit here. The exact
output is covered by CI, which regenerates docs/model.md and fails on a diff.
"""

import tomllib
import unittest
from pathlib import Path

from params_table import PRESET_TITLES, build, card_title, format_range, preset_keys

CONFIG_DIR = Path(__file__).resolve().parent.parent / "src/config"


class RealConfigTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        config = tomllib.loads((CONFIG_DIR / "ui-params.toml").read_text("utf-8"))
        cls.presets = tomllib.loads((CONFIG_DIR / "presets.toml").read_text("utf-8"))
        cls.fields = {key: table for key, table in config.items() if "section" in table}
        cls.card_titles = [
            line.removeprefix("#### ")
            for line in build(config, cls.presets).splitlines()
            if line.startswith("#### ")
        ]

    def test_every_parameter_has_exactly_one_card(self):
        for key, field in self.fields.items():
            with self.subTest(key):
                self.assertEqual(self.card_titles.count(card_title(field)), 1)

    def test_preset_card_comes_just_before_the_first_parameter_it_sets(self):
        for group, title in PRESET_TITLES.items():
            with self.subTest(group):
                first_parameter = min(
                    self.card_titles.index(card_title(self.fields[key]))
                    for key in preset_keys(self.presets[group], self.fields)
                )
                self.assertEqual(self.card_titles.index(title), first_parameter - 1)


class FormatRangeTest(unittest.TestCase):
    def test_closed_range(self):
        self.assertEqual(format_range({"min": 2, "max": 7}, None), "2–7")

    def test_negative_minimum_is_spelt_out(self):
        field = {"type": "percent", "min": -1, "max": 1}
        self.assertEqual(format_range(field, None), "-100% to 100%")

    def test_no_maximum(self):
        self.assertEqual(format_range({"min": 0}, None), "≥ 0")

    def test_no_minimum(self):
        self.assertEqual(format_range({"max": 7}, None), "≤ 7")

    def test_no_bounds(self):
        self.assertEqual(format_range({}, None), "")

    def test_select_lists_its_options(self):
        field = {"type": "select", "options": [{"label": "One"}, {"label": "Two"}]}
        self.assertEqual(format_range(field, None), "One, Two")

    def test_bands_split_the_range_at_their_edges(self):
        field = {"type": "percent", "min": 0, "max": 1}
        bands = [{"to": 0.33, "label": "Low"}, {"label": "High"}]
        self.assertEqual(format_range(field, bands), "Low: 0% to 33%; High: 33% to 100%")


if __name__ == "__main__":
    unittest.main()

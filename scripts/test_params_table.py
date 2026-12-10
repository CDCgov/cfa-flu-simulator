import subprocess
import sys
import tempfile
import tomllib
import unittest
from pathlib import Path

from params_table import build_tables, range_cell, update_file


class BandsTest(unittest.TestCase):
    def test_float_range_preserves_toml_decimal_notation(self):
        config_path = Path(__file__).resolve().parent.parent / "src/config/ui-params.toml"
        with config_path.open("rb") as file:
            config = tomllib.load(file)
        self.assertEqual(range_cell(config["r0"]), "1.0–2.0")
        self.assertEqual(range_cell({"min": 1, "max": 2}), "1–2")

    def test_ranges_with_missing_bounds(self):
        self.assertEqual(range_cell({}), "")
        self.assertEqual(range_cell({"min": 2}), "≥ 2")
        self.assertEqual(range_cell({"max": 7}), "≤ 7")
        self.assertEqual(range_cell({"min": 2, "max": 7}), "2–7")

    def test_band_boundaries_and_unlabelled_remainder(self):
        field = {
            "label": "Effectiveness",
            "type": "percent",
            "min": 0,
            "max": 1,
            "bands": [
                {"to": 0.33, "label": "Low"},
                {"to": 0.66, "label": "Typical"},
                {"label": "High"},
            ],
        }
        self.assertEqual(
            range_cell(field),
            "Low: 0% to 33%; Typical: 33% to 66%"
            "; High: 66% to 100%",
        )
        field["bands"] = [{"to": 0.5, "label": "Low"}]
        self.assertEqual(range_cell(field), "0%–100%; Low: 0% to 50%")
        field["bands"] = [{"to": 0.5}, {"label": "High"}]
        self.assertEqual(range_cell(field), "0%–100%; High: 50% to 100%")
        field["bands"] = [{"to": 2, "label": "All"}]
        self.assertEqual(range_cell(field), "All: 0% to 100%")

    def test_paired_band_source_in_parameter_and_preset_cards(self):
        bands = [{"to": 5, "label": "Low"}, {"label": "High"}]
        config = {
            "population_fraction_labels": {"default": ["Children", "Adults"]},
            "first": {
                "section": "vaccine",
                "label": "First dose",
                "type": "integer",
                "min": 0,
                "max": 10,
                "default": 1,
                "bands": bands,
                "range_with": "second",
            },
            "second": {
                "section": "vaccine",
                "label": "Second dose",
                "type": "integer",
                "min": 0,
                "max": 10,
                "default": 2,
            },
        }
        presets = {"vaccine": {"one": {"label": "One", "params": {"second": 2}}}}
        output = build_tables(config, presets)
        expected = "- **Range:** Low: 0 to 5; High: 5 to 10"
        self.assertEqual(output.count(expected), 2)
        self.assertIn("#### First dose\n\n- **Default:** 1\n", output)
        self.assertIn("#### Second dose\n\n" + expected, output)
        self.assertIn("##### One (default)\n\n- **Second dose:** 2", output)
        self.assertNotIn("<br>", output)
        self.assertNotIn("\n---\n", output)

    def test_preset_cards_use_fallbacks_and_keep_shared_details(self):
        config = {
            "population_fraction_labels": {"default": ["Children", "Adults"]},
            "r0": {
                "section": "scenario",
                "label": "R0",
                "type": "float",
                "min": 1,
                "max": 2,
                "default": 1.4,
                "tooltip": "Description",
                "citations": [{"text": "Study", "url": "https://example.com"}],
            },
        }
        presets = {
            "viral": {
                "low": {"label": "Low", "params": {"r0": 1.5}},
                "default": {"label": "Very high"},
            }
        }
        output = build_tables(config, presets)
        self.assertIn("##### Low\n\n- **R0:** 1.5", output)
        self.assertIn("##### Very high (default)\n\n- **R0:** 1.4", output)
        self.assertIn("#### R0\n\n- **Range:** 1–2", output)
        self.assertEqual(output.count("- **Range:** 1–2"), 1)
        self.assertEqual(output.count("- **Description:** Description"), 1)
        self.assertEqual(output.count("[Study](https://example.com)"), 1)

    def test_population_presets_use_one_compact_card(self):
        config = {
            "population_fraction_labels": {"default": ["Children", "Adults"]},
            "population": {
                "section": "scenario",
                "label": "Population size",
                "type": "integer",
                "min": 1,
                "default": 330_000_000,
                "tooltip": "Total population",
            },
        }
        presets = {
            "population": {
                "large": {"label": "Large", "params": {"population": 330_000_000}},
                "small": {"label": "Small", "params": {"population": 1_000_000}},
            }
        }
        output = build_tables(config, presets)
        self.assertIn(
            "#### Population size\n\n"
            "- **Presets:** 330,000,000 (default); 1,000,000\n"
            "- **Range:** ≥ 1\n"
            "- **Description:** Total population",
            output,
        )
        self.assertEqual(output.count("330,000,000"), 1)
        self.assertNotIn("##### Large", output)

    def test_bands_require_bounds(self):
        with self.assertRaisesRegex(ValueError, "Band bounds missing"):
            range_cell({"label": "Missing max", "min": 0, "bands": [{"label": "Low"}]})


class ParameterOrderTest(unittest.TestCase):
    def test_sidebar_order_and_preset_placement(self):
        root = Path(__file__).resolve().parent.parent
        with (root / "src/config/ui-params.toml").open("rb") as file:
            config = tomllib.load(file)
        with (root / "src/config/presets.toml").open("rb") as file:
            presets = tomllib.load(file)
        output = build_tables(config, presets)
        headings = [
            line for line in output.splitlines() if line.startswith("#### ")
        ]
        expected = [
            "Simulation duration (days)",
            "Population size",
            "Prior immunity",
            "Initial infections per million population",
            "Pandemic severity presets",
            "Basic reproduction number",
            "Latent period (days)",
            "Infectious period (days)",
            "Symptomatic fraction",
            "Symptomatic-hospitalization ratio",
            "Hospitalization-fatality ratio",
            "Number of doses",
            "Start of vaccination campaign",
            "Total doses available",
            "Administration rate",
            "Delay between doses (two-dose schedule only)",
            "Fraction of vaccinees who receive 2 doses (two-dose schedule only)",
            "Delay from dose to protection (days)",
            "Vaccine effectiveness against infection",
            "Vaccine effectiveness for susceptibility (2nd dose) (two-dose schedule only)",
            "Vaccine effectiveness against progression to symptomatic illness",
            "Effectiveness for symptomatic illness (2nd dose) (two-dose schedule only)",
            "Vaccine effectiveness against onward transmission",
            "Vaccine effectiveness for onward transmission (2nd dose) (two-dose schedule only)",
            "Fraction of symptomatic illnesses that receive outpatient antivirals",
            "Antiviral effectiveness against onward transmission",
            "Antiviral effectiveness against hospitalization",
            "Fraction of hospitalized patients that receive inpatient antivirals",
            "Antiviral effectiveness against death",
            "Start day",
            "Duration (days)",
            "Contact pattern presets",
            "Reduction in absolute contact rate",
        ]
        self.assertEqual(headings, [f"#### {heading}" for heading in expected])

    def test_contact_presets_are_compact_and_keep_all_pair_values(self):
        root = Path(__file__).resolve().parent.parent
        with (root / "src/config/ui-params.toml").open("rb") as file:
            config = tomllib.load(file)
        with (root / "src/config/presets.toml").open("rb") as file:
            presets = tomllib.load(file)
        output = build_tables(config, presets)
        self.assertIn(
            "- **Reduced child-child contact (default):** "
            "Child–child: 50%; Child–adult: 0%; Adult–adult: 0%",
            output,
        )
        self.assertIn(
            "- **Reduced adult-adult contact:** "
            "Child–child: 0%; Child–adult: 0%; Adult–adult: 50%",
            output,
        )
        self.assertIn(
            "- **All contacts reduced:** "
            "Child–child: 50%; Child–adult: 50%; Adult–adult: 50%",
            output,
        )
        self.assertNotIn("##### Reduced child-child contact", output)


class UpdateFileTest(unittest.TestCase):
    def test_cli_replaces_through_eof_and_is_idempotent(self):
        script = Path(__file__).with_name("params_table.py")
        generated = subprocess.run(
            [sys.executable, str(script)], check=True, capture_output=True
        ).stdout
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.md"
            prefix = b"# Model\n\n## Parameter values\n"
            path.write_bytes(prefix + b"Old table\n\n## Later section\nOld text\n")
            command = [sys.executable, str(script), str(path)]
            result = subprocess.run(command, check=True, capture_output=True)
            self.assertEqual(result.stdout, b"")
            self.assertEqual(path.read_bytes(), prefix + b"\n" + generated)
            subprocess.run(command, check=True, capture_output=True)
            self.assertEqual(path.read_bytes(), prefix + b"\n" + generated)

    def test_crlf_and_fenced_heading(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.md"
            prefix = b"```\r\n## Parameter values\r\n```\r\n## Parameter values\r\n"
            path.write_bytes(prefix + b"old\r\n")
            update_file(path, "### New\n\nTable\n")
            self.assertEqual(path.read_bytes(), prefix + b"\r\n### New\r\n\r\nTable\r\n")

    def test_missing_or_duplicate_heading_leaves_file_untouched(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.md"
            for content in (
                "```\n## Parameter values\n```\n",
                "## Parameter values\nold\n## Parameter values\n",
            ):
                with self.subTest(content=content):
                    path.write_text(content, encoding="utf-8")
                    with self.assertRaisesRegex(ValueError, "exactly one"):
                        update_file(path, "replacement\n")
                    self.assertEqual(path.read_text(encoding="utf-8"), content)


if __name__ == "__main__":
    unittest.main()

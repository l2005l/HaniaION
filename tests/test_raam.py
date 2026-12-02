"""Known-answer tests for the Klobuchar parsing and the RAAM conversion.

The expected values below were worked out by hand:
  alpha * (2^30, 2^27, 2^24, 2^24) -> 12, 3, -1, -2 -> bytes 0x0C 0x03 0xFF 0xFE
  beta  / (2^11, 2^14, 2^16, 2^16) -> 48, 7, -1, -5  -> bytes 0x30 0x07 0xFF 0xFB
"""
import pytest

import app

RINEX_V2 = """\
     2.10           N: GPS NAV DATA                         RINEX VERSION / TYPE
    1.1176D-08  2.2352D-08 -5.9605D-08 -1.1921D-07          ION ALPHA
    9.8304D+04  1.1469D+05 -6.5536D+04 -3.2768D+05          ION BETA
                                                            END OF HEADER
"""

RINEX_V3 = """\
     3.04           N: GNSS NAV DATA    M: MIXED            RINEX VERSION / TYPE
GPSA   1.1176D-08  2.2352D-08 -5.9605D-08 -1.1921D-07       IONOSPHERIC CORR
GPSB   9.8304D+04  1.1469D+05 -6.5536D+04 -3.2768D+05       IONOSPHERIC CORR
    18                                                      LEAP SECONDS
                                                            END OF HEADER
"""


def test_parse_rinex3_header():
    data = app.parse_klobuchar(RINEX_V3)
    assert data["alpha"] == pytest.approx([1.1176e-08, 2.2352e-08, -5.9605e-08, -1.1921e-07])
    assert data["beta"] == pytest.approx([9.8304e04, 1.1469e05, -6.5536e04, -3.2768e05])
    assert data["leap_seconds"] == 18


def test_parse_rinex2_needs_leap_seconds():
    # RINEX 2 sample above has no LEAP SECONDS line: must fail loudly, not guess.
    with pytest.raises(ValueError):
        app.parse_klobuchar(RINEX_V2)


def test_parse_rejects_missing_alpha():
    with pytest.raises(ValueError):
        app.parse_klobuchar("    18   LEAP SECONDS\n   END OF HEADER\n")


def test_parse_ignores_body_after_header():
    text = RINEX_V3 + "GPSA   9.0D-08  9.0D-08  9.0D-08  9.0D-08  IONOSPHERIC CORR\n"
    assert app.parse_klobuchar(text)["alpha"][0] == pytest.approx(1.1176e-08)


def test_format_for_raam_known_answer():
    raam = app.format_for_raam(app.parse_klobuchar(RINEX_V3))
    assert raam == {"data1": 0x0C03, "data2": 0xFFFE, "data3": 0x3007, "data4": 0xFFFB, "tls": 18}


def test_format_does_not_mutate_input():
    data = app.parse_klobuchar(RINEX_V3)
    before = (list(data["alpha"]), list(data["beta"]))
    app.format_for_raam(data)
    assert (data["alpha"], data["beta"]) == before


def test_data_words_fit_16_bits():
    raam = app.format_for_raam({"alpha": [1e-5] * 4, "beta": [1e7] * 4, "leap_seconds": 18})
    for key in ("data1", "data2", "data3", "data4"):
        assert 0 <= raam[key] <= 0xFFFF


def test_candidate_file_names_cover_both_naming_schemes():
    from datetime import date

    names = app.candidate_file_names(date(2026, 2, 1))
    assert "BRDC00IGS_R_20260320000_01D_MN.rnx.gz" in names
    assert "brdc0320.26n.gz" in names

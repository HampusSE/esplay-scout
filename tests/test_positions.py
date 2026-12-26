from backend.analysis import aggregate


def position_rows(labels):
    return [
        dict(metric="position_20s", value=label, date="2026-03-10", source="demo",
             source_id="fixture", partial=False, round=i)
        for i, label in enumerate(labels, start=1)
    ]


def test_tied_areas_do_not_depend_on_import_order():
    rows = position_rows(["Window", "Connector", None, "Window", "Connector", "Radarcell 30"])
    first = aggregate(rows, min_rounds=3, min_matches=1)
    reversed_profile = aggregate(rows[::-1], min_rounds=3, min_matches=1)
    for result in (first, reversed_profile, first["latest_match"]):
        metric = result["metrics"][0]
        assert metric["value"] == "Lika vanligt i 2 områden"
        assert metric["distribution"] == [
            {"label": "Connector", "rounds": 2}, {"label": "Window", "rounds": 2}
        ]
        assert (metric["numerator"], metric["located"], metric["denominator"]) == (2, 4, 6)
        assert not metric.get("weighted_fraction")


def test_distribution_limits_labels_without_losing_coverage():
    result = aggregate(position_rows(["A", "B", "C", "D", "C", None]))
    metric = result["metrics"][0]
    assert len(metric["distribution"]) == 3
    assert metric["value"] == "C"
    assert metric["located"] == 5
    assert metric["denominator"] == 6
    assert not metric["sufficient"]

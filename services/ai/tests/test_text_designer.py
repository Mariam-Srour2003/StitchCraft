import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import text_designer
from app.main import anthropic_client, app

ROWS = [
    "AAAAAAAA",
    "AABBBBAA",
    "ABBCCBBA",
    "ABCCCCBA",
    "ABCCCCBA",
    "ABBCCBBA",
    "AABBBBAA",
    "AAAAAAAA",
]
GOOD = {
    "title": "Orange flower",
    "palette": [
        {"key": "A", "hex": "#ffffff", "name": "white"},
        {"key": "B", "hex": "#ff8800", "name": "orange"},
        {"key": "C", "hex": "#552200", "name": "brown"},
    ],
    "rows": ROWS,
}
BODY = {"description": "an orange flower", "target_type": "fuse_bead", "width": 8, "height": 8, "color_count": 4}


class FakeMessages:
    def __init__(self, response):
        self.response = response
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        return self.response


def fake_client(stop_reason="end_turn", text=json.dumps(GOOD)):
    content = [] if text is None else [SimpleNamespace(type="text", text=text)]
    messages = FakeMessages(SimpleNamespace(stop_reason=stop_reason, content=content))
    return SimpleNamespace(beta=SimpleNamespace(messages=messages)), messages


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("TEXT_DESIGNER_ENABLED", "1")
    client, messages = fake_client()
    app.dependency_overrides[anthropic_client] = lambda: client
    yield TestClient(app), messages
    app.dependency_overrides.clear()


def use(client_and_messages):
    client, messages = client_and_messages
    app.dependency_overrides[anthropic_client] = lambda: client
    return messages


def test_status_reports_disabled_by_default(monkeypatch):
    monkeypatch.delenv("TEXT_DESIGNER_ENABLED", raising=False)
    assert TestClient(app).get("/text-design/status").json() == {"enabled": False, "model": "claude-opus-5-5"}


def test_refuses_and_sends_nothing_when_not_enabled(monkeypatch):
    monkeypatch.delenv("TEXT_DESIGNER_ENABLED", raising=False)
    messages = use(fake_client())
    try:
        response = TestClient(app).post("/text-design", json=BODY)
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert messages.calls == []


def test_returns_the_design_and_sends_the_request_once(api):
    test_client, messages = api
    response = test_client.post("/text-design", json={**BODY, "description": "  an orange\n flower  "})
    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "Orange flower"
    assert body["rows"] == ROWS
    assert [c["hex"] for c in body["palette"]] == ["#FFFFFF", "#FF8800", "#552200"]
    assert (body["width"], body["height"], body["repaired_cells"]) == (8, 8, 0)
    call = messages.calls[0]
    assert call["output_config"]["format"]["schema"] == text_designer.OUTPUT_SCHEMA
    text = call["messages"][0]["content"][0]["text"]
    assert "8 cells wide by 8 cells tall, at most 4 colours" in text
    assert "fuse-bead" in text
    assert "Description: an orange flower" in text  # whitespace collapsed


@pytest.mark.parametrize(
    "change",
    [{"width": 7}, {"width": 65}, {"color_count": 17}, {"description": "hi"}, {"target_type": "knitting"}],
)
def test_validates_the_request(api, change):
    test_client, messages = api
    assert test_client.post("/text-design", json={**BODY, **change}).status_code == 422
    assert messages.calls == []


@pytest.mark.parametrize(
    ("stop_reason", "text", "message"),
    [
        ("refusal", json.dumps(GOOD), "declined"),
        ("max_tokens", json.dumps(GOOD), "cut off"),
        ("end_turn", None, "no design"),
        ("end_turn", "not json", "could not be read"),
    ],
)
def test_explains_unusable_answers(stop_reason, text, message, monkeypatch):
    monkeypatch.setenv("TEXT_DESIGNER_ENABLED", "1")
    use(fake_client(stop_reason, text))
    try:
        response = TestClient(app).post("/text-design", json=BODY)
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 422
    assert message in response.json()["detail"]


def raw(rows, palette=None):
    return text_designer.TextDesign.model_validate({"title": " t ", "palette": palette or GOOD["palette"], "rows": rows})


def test_tidy_pads_trims_and_fills_unknown_cells_with_the_main_colour():
    rows = ["AAAAAAAAXX", "ABBBBBA", *ROWS[2:7]]  # too long, too short, one row missing
    design = text_designer.tidy(raw(rows), 8, 8, 4)
    assert design.rows[0] == "AAAAAAAA"
    assert design.rows[1] == "ABBBBBAA"
    assert design.rows[7] == "AAAAAAAA"
    assert design.repaired_cells == 1 + 8
    assert all(len(r) == 8 for r in design.rows) and len(design.rows) == 8


def test_tidy_drops_bad_and_duplicate_colours_and_keeps_the_limit():
    palette = [
        {"key": "a", "hex": "ffffff", "name": "white"},
        {"key": "A", "hex": "#000000", "name": "duplicate key"},
        {"key": "B", "hex": "orange", "name": "not a colour"},
        {"key": "C", "hex": "#552200", "name": "brown"},
    ]
    rows = [r.replace("B", "C") for r in ROWS]
    design = text_designer.tidy(raw(rows, palette), 8, 8, 2)
    assert [(c.key, c.hex) for c in design.palette] == [("A", "#FFFFFF"), ("C", "#552200")]


def test_tidy_drops_unused_colours():
    rows = ["A" * 8] * 8
    assert [c.key for c in text_designer.tidy(raw(rows), 8, 8, 4).palette] == ["A"]


def test_tidy_rejects_answers_that_do_not_fit_the_grid():
    with pytest.raises(text_designer.TextDesignUnavailable):
        text_designer.tidy(raw(["AB"] * 3), 8, 8, 4)

"""Standalone offline report, generated from saved synthetic predictions."""
import base64
import io
import json
from html import escape
from matplotlib.figure import Figure


def report(uid: str, result: dict) -> str:
    fig = Figure(figsize=(10, 4), layout="constrained")
    tables = ""
    for ax, (task, views) in zip(fig.subplots(1, 2), result["scores"].items()):
        ax.bar(list(views), [v["accuracy"] for v in views.values()], color="#2365ae")
        ax.axhline(1/(3 if task == "count" else 2), color="gray", linestyle=":")
        ax.set(title=task, ylim=(0, 1), ylabel="Balanced accuracy")
        tables += f"<h3>{task}</h3><table><tr><th>View<th>Balanced accuracy<th>Macro F1<th>Log loss<th>Tree<th>Dummy<th>Shuffled"
        for name, v in views.items():
            tables += f"<tr><td>{name}" + "".join(f"<td>{v[k]:.4f}" for k in
                ("accuracy", "f1", "loss", "tree", "dummy", "shuffled"))
        delta, lo, hi = result["comparisons"][task]
        tables += f"</table><p>Bins minus spectrum {delta:+.2%} (95% interval {lo:+.2%} to {hi:+.2%}).</p>"
    buf = io.BytesIO()
    fig.savefig(buf, format="png")
    png = base64.b64encode(buf.getvalue()).decode()
    summary = escape(json.dumps({k: v for k, v in result.items() if k not in
                     ("scores", "manifest")}, indent=2))
    return f"""<!doctype html><meta charset="utf-8"><title>can u hear me? · {uid}</title>
    <style>body{{max-width:960px;margin:4em auto;font:16px/1.6 system-ui;color:#172940}}
    img{{width:100%}}td,th{{padding:8px;border-bottom:1px solid #ccc}}pre{{white-space:pre-wrap;overflow-wrap:anywhere}}</style>
    <h1>can u hear me? · Simulation study</h1><p>{uid}</p>
    <h2>Objective</h2>Can energy summaries preserve burst count while reducing tone band disclosure?
    <h2>Methods</h2>1,200 generated two-second signals at 8 kHz, balanced across six count and band
    combinations. Each stratum contributes 140 training, 30 validation and 30 test families.
    Compare pooled log STFT power, 50 ms RMS and global RMS using standardized logistic regression
    selected by validation log loss. Dotted lines show balanced chance. Intervals use 2,000 paired
    stratified bootstrap replicates conditional on the trained models.
    <img alt="Held-out accuracy by representation" src="data:image/png;base64,{png}">{tables}
    <h2>Conclusion and limits</h2>Count measures utility. Band measures predictability of an
    artificial attribute. Interpret both differences together. Model disagreement, weak baselines
    or unstable controls warrant further investigation. One run cannot establish privacy,
    hardware behavior or generalization to people. Repeated test inspection is exploratory.
    <h2>Configuration and provenance</h2><pre>{summary}</pre>
    <details><summary>Predictions, confusion matrices, validation curves and split manifest</summary>
    <pre>{escape(json.dumps(result, indent=2))}</pre></details>"""

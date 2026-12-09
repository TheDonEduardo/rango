"""Prueba el generador de casos (tools/casos.py) con datos simulados, sin red.
Uso: python -I tools/test_casos.py
"""
import importlib.util
import math
import re
import sys
import types
from pathlib import Path

import pandas as pd

AQUI = Path(__file__).resolve().parent
fallos = []


def cargar(fake_yf):
    sys.modules["yfinance"] = fake_yf
    spec = importlib.util.spec_from_file_location("casos", AQUI / "casos.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def ticker(earnings):
    fechas = pd.to_datetime(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31", "2025-09-30"])
    q = pd.DataFrame([[1000e6, 950e6, 900e6, 850e6, 800e6], [600e6, 560e6, 530e6, 500e6, 470e6]],
                     index=["Total Revenue", "Gross Profit"], columns=fechas)
    t = types.SimpleNamespace()
    t.info = {"shortName": "Prueba Inc.", "financialCurrency": "USD", "currency": "USD", "currentPrice": 100.0,
              "trailingEps": 4.0, "regularMarketTime": 1794268800, "sector": "Technology"}
    t.quarterly_income_stmt = q
    t.quarterly_cashflow = pd.DataFrame()
    t.earnings_history = earnings
    return t


def fake(earnings):
    return types.SimpleNamespace(Ticker=lambda tk: ticker(earnings))


idx = pd.to_datetime(["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"])

# 1) Sin columna methodology: no se genera ningún caso de sorpresas (no se sabe si es ajustado).
sin_metodo = pd.DataFrame({"epsActual": [1.1, 1.2, 1.3, 1.4], "epsEstimate": [1.0, 1.1, 1.2, 1.3]}, index=idx)
out = cargar(fake(sin_metodo)).casos_de("TEST")
if out["f5a"]:
    fallos.append("sin methodology genera casos de sorpresas")

# 2) Estimaciones vacías: no se cae y conserva los demás casos de la empresa.
vacio = pd.DataFrame({"epsActual": [None] * 4, "epsEstimate": [None] * 4, "methodology": ["normalized"] * 4}, index=idx)
try:
    out = cargar(fake(vacio)).casos_de("TEST")
    if not out["f1a"] or not out["f6a"]:
        fallos.append("sin estimaciones se pierden los demás casos")
except Exception as e:
    fallos.append(f"sin estimaciones lanza {type(e).__name__}: {e}")

# 3) Ajustado completo: genera la sorpresa y el recuento; precio fechado al cierre de mercado, no hoy.
ok = pd.DataFrame({"epsActual": [1.1, 1.0, 1.3, 1.4], "epsEstimate": [1.0, 1.1, 1.2, 1.3],
                   "methodology": ["normalized"] * 4}, index=idx)
mod = cargar(fake(ok))
out = mod.casos_de("TEST")
recuento = [e for e in out["f5a"] if "table" in e]
if len(out["f5a"]) != 2 or not recuento or recuento[0]["a"] != 3:
    fallos.append(f"ajustado: se esperaban 2 casos y 3 batidas, hay {out['f5a']}")
per = [e for e in out["f2a"] if "cierre del" in e["q"]]
if not per:
    fallos.append("el PER no se fecha al cierre de mercado")
if set(out) != set(mod.LECCIONES_CASOS):
    fallos.append("casos_de no usa LECCIONES_CASOS")

# 4) ROIC y revisiones de estimaciones: cuentas con las cifras que ve el usuario y plural correcto.
f4 = pd.to_datetime(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"])
qi = pd.DataFrame([[250e6] * 4, [50e6] * 4, [200e6] * 4], index=["Operating Income", "Tax Provision", "Pretax Income"], columns=f4)
bs = pd.DataFrame([[400e6], [100e6], [700e6]], index=["Total Debt", "Cash Cash Equivalents And Short Term Investments", "Stockholders Equity"],
                  columns=pd.to_datetime(["2026-09-30"]))
trend = pd.DataFrame({"current": [5.5], "90daysAgo": [5.0]}, index=["0y"])
revs = pd.DataFrame({"upLast30days": [1], "downLast30days": [3]}, index=["0y"])
rt = types.SimpleNamespace(info={"shortName": "Prueba Inc.", "financialCurrency": "USD", "sector": "Technology", "totalDebt": 400e6},
                           quarterly_income_stmt=qi, quarterly_balance_sheet=bs, eps_trend=trend, eps_revisions=revs)
mod = cargar(types.SimpleNamespace(Ticker=lambda tk: rt))
out = mod.casos_roic_estimaciones("TEST")
# 1.000 × (1 − 0,25) = 750; capital invertido 400 + 700 − 100 = 1.000 → 75 %
if [e["a"] for e in out["f7a"]] != [75.0]:
    fallos.append(f"ROIC mal calculado: {out['f7a']}")
if [e["a"] for e in out["f10b"]] != [10.0, 25.0] or "1 analista subió" not in out["f10b"][1]["q"]:
    fallos.append(f"revisiones mal calculadas: {[(e['a'], e['q']) for e in out['f10b']]}")
rt.info = dict(rt.info, sector="Financial Services")
if mod.casos_roic_estimaciones("TEST")["f7a"]:
    fallos.append("ROIC en un banco")

# 5) Casos técnicos con velas simuladas: cifras coherentes, nada negativo y tamaño redondeado hacia abajo.
import numpy as np
dias = pd.bdate_range("2024-11-01", periods=300, tz="America/New_York")
cierre = pd.Series(np.linspace(50, 80, 300), index=dias)
velas = pd.DataFrame({"Open": cierre.shift(1).fillna(50), "High": cierre + 1, "Low": cierre - 1, "Close": cierre}, index=dias)
velas.iloc[200, velas.columns.get_loc("Open")] = cierre.iloc[199] * 1.08  # hueco del 8 %, que se cierra al día siguiente
velas.iloc[200, velas.columns.get_loc("Low")] = cierre.iloc[199] * 1.07
tec = types.SimpleNamespace(info={"shortName": "Prueba Inc.", "currency": "USD"}, history=lambda **k: velas)
mod = cargar(types.SimpleNamespace(Ticker=lambda tk: tec))
indice = pd.Series(np.linspace(4000, 4400, 300), index=dias)
out = mod.casos_tecnicos("TEST", indice)
for k in ("t1", "t2", "r1", "r2", "rs1", "g2"):
    if not out[k]:
        fallos.append(f"casos técnicos: sin casos de {k}")
    for e in out[k]:
        if e["a"] < 0 or e["a"] >= 1000:
            fallos.append(f"casos técnicos: respuesta fuera de rango en {k}: {e['a']}")
if out["r2"]:
    atr = float(out["r2"][0]["q"].split("es de ")[1].split(" ")[0].replace(",", "."))
    if out["r2"][0]["a"] != int(500 // (2 * atr)):
        fallos.append(f"casos técnicos: tamaño mal redondeado ({out['r2'][0]['a']} con ATR {atr})")
if out["g2"] and ("8,0 %" not in out["g2"][0]["why"] or "11/08/2025 el precio volvió" not in out["g2"][0]["why"]):
    fallos.append(f"casos técnicos: hueco mal medido: {out['g2'][0]['why']}")
if out["t2"] and "por encima de ese umbral" not in out["t2"][-1]["why"]:
    fallos.append("casos técnicos: +60 % sobre el mínimo debería quedar por encima del umbral de Minervini")
for k in ("t1", "t2"):
    for e in out[k]:
        if re.search(r"cumple|crea valor", e["why"]) or "−" in e["why"].split("=")[1][:6]:
            fallos.append(f"casos técnicos: {k} juzga el valor o lleva un signo negativo: {e['why']}")
if out["t1"] and "por encima de la media" not in out["t1"][0]["q"]:
    fallos.append(f"casos técnicos: t1 debe preguntar por encima/debajo: {out['t1'][0]['q']}")
if mod.es(-0.04, 1) != "0,0" or mod.es(-1.5, 1) != "−1,5":
    fallos.append("es(): −0,0 debe escribirse 0,0")

# Básico: resultado de un año (subida y caída) y recuperación tras la mayor caída.
dias = pd.date_range("2024-01-01", "2026-11-06", freq="B")
n = len(dias)
sube = pd.DataFrame({"Close": [100 + 50 * i / (n - 1) for i in range(n)]}, index=dias)
baja = pd.DataFrame({"Close": [100 - 40 * i / (n - 1) for i in range(n)]}, index=dias)
for nombre_s, datos, verbo in (("sube", sube, "subió"), ("baja", baja, "cayó")):
    m = cargar(types.SimpleNamespace(Ticker=lambda tk, d=datos: types.SimpleNamespace(
        info={"shortName": "Prueba Inc.", "currency": "USD"}, history=lambda **k: d)))
    m.tickers = lambda: ["TEST"]
    ob = m.casos_basico()
    if not ob["ba1"] or verbo not in ob["ba1"][0]["q"] or not (0 < ob["ba1"][0]["a"] < 1000):
        fallos.append(f"casos básico ({nombre_s}): ba1 mal generado: {ob['ba1'][:1]}")
    if not ob["bd1"] or verbo not in ob["bd1"][0]["q"]:
        fallos.append(f"casos básico ({nombre_s}): bd1 mal generado")
    if nombre_s == "baja":
        if not ob["bb1"]:
            fallos.append("casos básico: falta bb1 con una caída del 40 %")
        else:
            e = ob["bb1"][0]
            if abs(e["a"] - 66.7) > 0.11 or "40,0 %" not in e["q"]:
                fallos.append(f"casos básico: recuperación mal calculada: {e['a']} · {e['q']}")
    elif ob["bb1"]:
        fallos.append("casos básico: bb1 sin caída relevante")

# Caso final de Fundamental: sin estado de flujos no genera nada ni se cae.
try:
    oa = cargar(fake(ok)).casos_analisis("TEST")
    if oa["zf1"] or oa["zf2"]:
        fallos.append("casos de análisis: genera casos sin flujo de caja")
except Exception as e:
    fallos.append(f"casos de análisis lanza {type(e).__name__}: {e}")

# Mercado de la semana: con una serie que sube, pregunta «subió» y calcula la variación entre viernes.
def cargar_mercado(fake_yf):
    sys.modules["yfinance"] = fake_yf
    spec = importlib.util.spec_from_file_location("mercado", AQUI / "mercado.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


dias_m = pd.bdate_range("2026-10-26", "2026-11-13")
serie_m = pd.DataFrame({"Close": [100.0 + i for i in range(len(dias_m))]}, index=dias_m)
mm = cargar_mercado(types.SimpleNamespace(Ticker=lambda tk: types.SimpleNamespace(info={"shortName": tk}, history=lambda **k: serie_m)))
mm.tickers = lambda: ["AAA", "BBB", "CCC", "DDD"]
exm, _ = mm.generar()
if len(exm) < 3:
    fallos.append(f"mercado: solo {len(exm)} preguntas")
sp_m = next((e for e in exm if e["caso"] == "S&P 500"), None)
# Viernes 6 de noviembre: 109; viernes 13: 114. 114 ÷ 109 − 1 = 4,59 %.
if not sp_m or "subió" not in sp_m["q"] or abs(sp_m["a"] - 4.59) > 0.006 or "06/11/2026" not in sp_m["q"]:
    fallos.append(f"mercado: variación semanal mal calculada: {sp_m}")
if any(e["caso"] == "Cartera" for e in exm):
    fallos.append("mercado: pregunta de la cartera sin un ganador claro")
if len(mm.elegir(exm)) > 6:
    fallos.append("mercado: más de 6 preguntas")

# Materias primas: series simuladas (sin red) y casos límite.
mmp = cargar(types.SimpleNamespace(Ticker=lambda tk: None))
d_mp = pd.bdate_range("2019-01-01", "2026-11-06")
k = len(d_mp)
oro_s = pd.Series([100 + 80 * i / k if i < k * 0.6 else (100 + 48 - 60 * (i - k * 0.6) / (k * 0.4)) for i in range(k)], index=d_mp)
plata_s = pd.Series([20 + 5 * math.sin(i / 120) + 0.002 * i for i in range(k)], index=d_mp, dtype=float)
cobre_s = pd.Series([4 + 0.3 * ((i % 500) / 500) + 0.001 * i / 10 for i in range(k)], index=d_mp, dtype=float)
eur_s = pd.Series([1.10 + 0.0001 * (i % 300) for i in range(k)], index=d_mp)
om = mmp.casos_materias(oro_s, plata_s, cobre_s, eur_s)
for kk in ("mp8", "mp9", "mp10", "mp11", "mp12"):
    if not om[kk]:
        fallos.append(f"materias: sin casos de {kk}")
for kk, lista in om.items():
    for e in lista:
        if e["a"] < 0 or e["a"] >= 1000 or not e["caso"] or "Redondea" not in e["q"]:
            fallos.append(f"materias: caso mal formado en {kk}: {e}")
if om["mp8"]:
    e = om["mp8"][0]
    if "tendría que subir" not in e["q"] or e["a"] <= 0:
        fallos.append(f"materias: subida necesaria mal generada: {e}")
# Serie vacía y salto absurdo (40 %): se descartan sin lanzar.
vac = pd.Series([], dtype=float)
try:
    ov = mmp.casos_materias(vac, vac, vac, vac)
    if any(ov.values()):
        fallos.append("materias: genera casos con series vacías")
except Exception as e:
    fallos.append(f"materias: serie vacía lanza {type(e).__name__}: {e}")
salto = cobre_s.copy()
salto.iloc[-100:] = salto.iloc[-100:] * 1.4
if mmp.casos_materias(oro_s, plata_s, salto, eur_s)["mp11"] or mmp.casos_materias(oro_s, plata_s, salto, eur_s)["mp12"]:
    fallos.append("materias: no descarta un salto del 40 % en un día")
# Sin caída (precio siempre al alza): no hay caso de recuperación ni de distancia al máximo.
sube_s = pd.Series([100 + i * 0.1 for i in range(k)], index=d_mp)
os_ = mmp.casos_materias(sube_s, plata_s, sube_s, eur_s)
if os_["mp12"] or [e for e in os_["mp8"] if "tendría que subir" in e["q"]]:
    fallos.append("materias: caso de caída sin caída")
# Plata: mejor menos peor año con cifras redondeadas.
if om["mp9"]:
    e = om["mp9"][0]
    vals = [float(r[1].replace(" %", "").replace("−", "-").replace(",", ".")) for r in e["table"]["rows"]]
    if abs(e["a"] - round(max(vals) - min(vals), 1)) > 0.01:
        fallos.append(f"materias: oscilación de la plata mal calculada: {e['a']} con {vals}")
# Ratio oro/plata: a = oro ÷ plata con las cifras del enunciado.
if om["mp10"]:
    e = om["mp10"][0]
    num = [float(x.replace(".", "").replace(",", ".")) for x in re.findall(r"([\d.]+,\d{2}) \$", e["q"])]
    if abs(e["a"] - round(num[0] / num[1], 1)) > 0.01:
        fallos.append(f"materias: ratio mal calculado: {e['a']} con {num}")

# Materias primas 2: petróleo, gas natural y agrícolas con series simuladas.
brent_s = pd.Series([70 + 0.005 * i + 3 * math.sin(i / 90) for i in range(k)], index=d_mp, dtype=float)
wti_s = brent_s - 4.0
gas_s = pd.Series([3 + math.sin(i / 70) for i in range(k)], index=d_mp, dtype=float)
trigo_s = pd.Series([500 + 0.1 * i + 40 * math.sin(i / 100) for i in range(k)], index=d_mp, dtype=float)
maiz_s = pd.Series([400 + 30 * math.sin(i / 80) for i in range(k)], index=d_mp, dtype=float)
ex2 = {"brent": brent_s, "wti": wti_s, "gas": gas_s, "trigo": trigo_s, "maiz": maiz_s}
o2 = mmp.casos_materias(oro_s, plata_s, cobre_s, eur_s, ex2)
for kk in ("mp13", "mp14", "mp15", "mp16", "mp17", "mp18"):
    if not o2[kk]:
        fallos.append(f"materias: sin casos de {kk}")
    for e in o2[kk]:
        if e["a"] < 0 or e["a"] >= 1000 or not e["caso"] or "Redondea" not in e["q"]:
            fallos.append(f"materias: caso mal formado en {kk}: {e}")
if len(o2["mp13"]) == 2:
    b, w = [float(x.replace(".", "").replace(",", ".")) for x in re.findall(r"([\d.]+,\d{2}) \$", o2["mp13"][0]["q"])][:2]
    if abs(o2["mp13"][0]["a"] - round(b - w, 2)) > 0.001 or abs(o2["mp13"][1]["a"] - round((b - w) / w * 100, 1)) > 0.01:
        fallos.append(f"materias: diferencia Brent-WTI mal calculada: {o2['mp13']}")
# Brent por debajo del WTI: se descarta; un salto del 40 % en el gas: se descarta.
inv = mmp.casos_materias(oro_s, plata_s, cobre_s, eur_s, {**ex2, "wti": brent_s + 4.0})
if inv["mp13"]:
    fallos.append("materias: genera diferencia Brent-WTI negativa")
gsalto = gas_s.copy()
gsalto.iloc[-100:] = gsalto.iloc[-100:] * 1.5
og = mmp.casos_materias(oro_s, plata_s, cobre_s, eur_s, {**ex2, "gas": gsalto})
if og["mp15"] or og["mp16"]:
    fallos.append("materias: no descarta un salto del 50 % en el gas")
if o2["mp17"] and "centavos" not in o2["mp17"][0]["q"]:
    fallos.append("materias: el trigo no indica las unidades")

if fallos:
    print("FALLOS:\n- " + "\n- ".join(fallos))
    sys.exit(1)
print("OK: generador de casos (sin methodology, sin estimaciones, ajustado, fecha de cierre, ROIC, revisiones, técnicos, básico, materias primas, mercado)")

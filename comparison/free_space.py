"""Independent open-space check of impedance and external inductance for the bare unbacked cases.

Use constant-charge panels with exact logarithmic integrals and midpoint
collocation. Solve for the additive potential and impose zero net charge.
Dimensions in microns are valid because the net charge vanishes.
"""
import json
from pathlib import Path

import numpy as np

C = 299792458
EPS = 8.8541878188e-12


def evaluate(n, pair=False, dw=25.4, gap=150, ground=400):
    # Known Sierra fixtures only. Use independent coordinates, no app mesh.
    centers = [-172.5, 172.5] if pair else [0]
    gx = centers[-1] + 92.5 + gap + ground / 2
    points, ends, nets = [], [], []
    frac = 0.5 * (1 - np.cos(np.linspace(0, np.pi, n + 1)))
    for k, x in enumerate(centers + [-gx, gx]):
        w = (185 if k < len(centers) else ground) / 2
        v = w - dw / 2
        polygon = [x-w, x+w, x+v+35j, x-v+35j, x-w]
        for a, b in zip(polygon, polygon[1:]):
            z = a + (b-a)*frac
            points.extend(z[:-1])
            ends.extend(z[1:])
            nets.extend([k]*n)
    a = np.asarray(points)
    edge = np.asarray(ends) - a
    length = np.abs(edge)
    targets = (a+edge/2)[:, None]

    def potential(start, vector):
        offset = (targets-start) * (vector.conj()/length)
        x, y = offset.real, np.abs(offset.imag)

        def primitive(t):
            return t * (np.log(np.hypot(t, y))-1) + y*np.arctan2(t, y)

        return (primitive(x-length) - primitive(x)) / length

    direct = potential(a, edge)
    A = np.ones((len(a)+1, len(a)+1))
    A[-1, -1] = 0
    excitations = np.zeros((len(a)+1, len(centers)))
    excitations[:-1] = np.equal.outer(nets, np.arange(len(centers)))

    def capacitance(kernel):
        A[:-1, :-1] = kernel
        charges = np.linalg.solve(A, excitations)
        assert np.max(abs(charges[:-1].sum(axis=0))) < 1e-10
        return (excitations.T @ charges) * (2*np.pi*EPS)

    vacuum = capacitance(direct)
    L = np.linalg.inv(vacuum) / C**2
    # Air / 100 µm slab / air. Expand the electrostatic reflection factor
    # r(1-exp(-2kh))/(1-r² exp(-2kh)) as repeated mirror sources.
    er, h = 4.1, 100
    r = (1-er)/(1+er)
    kernel = direct + r * potential(a.conj(), edge.conj())
    coeff = -r * (1-r*r)
    for j in range(1, 40):
        if abs(coeff) < 1e-10:
            break
        kernel += coeff * potential(a.conj()-2j*h*j, edge.conj())
        coeff *= r*r
    cap = capacitance(kernel)
    out = dict(L=(L[0]*1e9).tolist(), cap=(cap[0]*1e12).tolist())
    if pair:
        out["z"] = 2*np.sqrt((L[0,0]-L[0,1])/(cap[0,0]-cap[0,1]))
        out["even"] = np.sqrt(L[0].sum()/cap[0].sum())
    else:
        out["z"] = np.sqrt(L[0,0]/cap[0,0])
    return out


if __name__ == "__main__":
    cases = dict(UF1={}, UF2=dict(dw=0), UF3=dict(gap=75),
                 FP1=dict(pair=True), FP2=dict(pair=True, dw=0))
    for width in (200, 800, 1600, 2540):
        cases["W"+str(width)] = dict(ground=width)
    results = {key: [evaluate(n, **kw) for n in (32, 64)] for key, kw in cases.items()}
    Path(__file__).with_name("free-space.json").write_text(json.dumps(results, indent=2))
    for key, (a, b) in results.items():
        print(key, a["z"], b["z"], flush=True)




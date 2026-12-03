"""Dropout on two-moons: a small numpy network trained with a chosen dropout rate.

Settings come from the JSON file in RG_PARAMS_FILE and the metrics go to the JSON file in RG_METRICS_FILE
(both set by the runner). Without them it runs with the defaults and prints the metrics, so it also works by hand:
    python dropout_two_moons.py
"""
import json
import os
import time

import numpy as np
from sklearn.datasets import make_moons

DEFAULTS = {
    "dropout": 0.5,
    "hidden_units": 128,
    "epochs": 400,
    "learning_rate": 0.01,
    "noise": 0.3,
    "n_samples": 400,
    "train_fraction": 0.2,
    "seed": 0,
}


def load_params():
    params = dict(DEFAULTS)
    path = os.environ.get("RG_PARAMS_FILE")
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            params.update(json.load(f))
    return params


def relu(x):
    return np.maximum(x, 0.0)


def sigmoid(x):
    return 1.0 / (1.0 + np.exp(-np.clip(x, -30, 30)))


def init_layers(rng, hidden):
    sizes = [2, hidden, hidden, 1]
    weights = []
    for n_in, n_out in zip(sizes[:-1], sizes[1:]):
        weights.append([rng.normal(0.0, np.sqrt(2.0 / n_in), (n_in, n_out)), np.zeros(n_out)])
    return weights


def forward(layers, x, rate, rng):
    """Inverted dropout on both hidden layers: kept units are scaled up while training, nothing changes at test time."""
    cache = []
    h = x
    for w, b in layers[:-1]:
        z = h @ w + b
        a = relu(z)
        if rng is not None and rate > 0:
            mask = (rng.random(a.shape) >= rate) / (1.0 - rate)
        else:
            mask = np.ones_like(a)
        cache.append((h, z, mask))
        h = a * mask
    w, b = layers[-1]
    out = sigmoid(h @ w + b)
    cache.append((h, None, None))
    return out, cache


def accuracy(layers, x, y):
    out, _ = forward(layers, x, 0.0, None)
    return float(np.mean((out[:, 0] > 0.5) == y))


def log_loss(layers, x, y):
    out, _ = forward(layers, x, 0.0, None)
    p = np.clip(out[:, 0], 1e-7, 1 - 1e-7)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def train(params):
    rng = np.random.default_rng(int(params["seed"]))
    x, y = make_moons(n_samples=int(params["n_samples"]), noise=float(params["noise"]),
                      random_state=int(params["seed"]))
    order = rng.permutation(len(x))
    n_train = max(10, int(len(x) * float(params["train_fraction"])))
    train_idx, test_idx = order[:n_train], order[n_train:]
    x_train, y_train, x_test, y_test = x[train_idx], y[train_idx], x[test_idx], y[test_idx]

    layers = init_layers(rng, int(params["hidden_units"]))
    rate = float(params["dropout"])
    lr = float(params["learning_rate"])
    # Adam state per weight and bias
    moments = [[np.zeros_like(p) for p in layer] for layer in layers]
    squares = [[np.zeros_like(p) for p in layer] for layer in layers]
    beta1, beta2, eps = 0.9, 0.999, 1e-8
    epochs = int(params["epochs"])

    for epoch in range(1, epochs + 1):
        out, cache = forward(layers, x_train, rate, rng)
        grad = (out - y_train[:, None]) / len(x_train)
        grads = []
        for i in range(len(layers) - 1, -1, -1):
            h, _, _ = cache[i]
            w, _ = layers[i]
            grads.append((h.T @ grad, grad.sum(axis=0)))
            if i > 0:
                _, z, mask = cache[i - 1]
                grad = (grad @ w.T) * mask * (z > 0)
        grads.reverse()
        for i, (dw, db) in enumerate(grads):
            for j, g in enumerate((dw, db)):
                moments[i][j] = beta1 * moments[i][j] + (1 - beta1) * g
                squares[i][j] = beta2 * squares[i][j] + (1 - beta2) * g * g
                m_hat = moments[i][j] / (1 - beta1 ** epoch)
                v_hat = squares[i][j] / (1 - beta2 ** epoch)
                layers[i][j] = layers[i][j] - lr * m_hat / (np.sqrt(v_hat) + eps)
        if epoch % max(1, epochs // 10) == 0 or epoch == epochs:
            print(f"epoch {epoch}/{epochs} train_loss={log_loss(layers, x_train, y_train):.4f} "
                  f"test_acc={accuracy(layers, x_test, y_test):.4f}", flush=True)

    train_acc = accuracy(layers, x_train, y_train)
    test_acc = accuracy(layers, x_test, y_test)
    return {
        "train_accuracy": round(train_acc, 4),
        "test_accuracy": round(test_acc, 4),
        "generalization_gap": round(train_acc - test_acc, 4),
        "test_loss": round(log_loss(layers, x_test, y_test), 4),
        "train_size": int(len(x_train)),
        "test_size": int(len(x_test)),
    }


def main():
    params = load_params()
    print(f"params: {json.dumps(params, sort_keys=True)}", flush=True)
    started = time.time()
    metrics = train(params)
    metrics["seconds"] = round(time.time() - started, 2)
    print(f"metrics: {json.dumps(metrics, sort_keys=True)}", flush=True)
    path = os.environ.get("RG_METRICS_FILE")
    if path:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(metrics, f)


if __name__ == "__main__":
    main()

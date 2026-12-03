# Sample: Dropout on two-moons

A small reproduction of the idea in "Dropout: A Simple Way to Prevent Neural Networks from Overfitting"
(Srivastava et al., JMLR 2014) that runs in under a second on a laptop CPU.

`dropout_two_moons.py` trains a numpy network (2 hidden layers of 128 units, Adam, 400 full-batch epochs) on a
small noisy two-moons training set (80 points) and tests it on 320 points. Only numpy and scikit-learn
(for `make_moons`) are needed.

Settings (all optional): `dropout`, `hidden_units`, `epochs`, `learning_rate`, `noise`, `n_samples`,
`train_fraction`, `seed`. The runner passes them in `RG_PARAMS_FILE` and reads metrics from `RG_METRICS_FILE`.
Metrics: `train_accuracy`, `test_accuracy`, `generalization_gap` (train minus test accuracy), `test_loss`, `seconds`.

## Reference numbers

The paper does not report results on two-moons, so the "reported" metrics of the sample experiment are our own
reference run (dropout 0.5, seed 0), measured with Python 3.11, numpy 2.2.6 and scikit-learn 1.6.1:

| seed | dropout | test accuracy | gap | test loss |
|---|---|---|---|---|
| 0 | 0.0 | 0.825 | 0.175 | 1.753 |
| 0 | 0.5 | 0.828 | 0.147 | 1.035 |
| 1 | 0.0 | 0.803 | 0.197 | 1.394 |
| 1 | 0.5 | 0.872 | 0.078 | 0.617 |
| 2 | 0.0 | 0.878 | 0.122 | 1.356 |
| 2 | 0.5 | 0.859 | 0.128 | 0.524 |

Dropout lowers the test loss on every seed (the network without dropout is very sure of its wrong answers).
Accuracy and the gap move around from seed to seed, so one run is not enough to say more: run several seeds.

## Load it into a workspace

`POST /api/v1/workspaces/{workspaceId}/samples/dropout-two-moons` adds the paper, the dataset and the question as
nodes and creates the experiment. The Planner and EnvSetup then prepare the run, which waits for your approval.

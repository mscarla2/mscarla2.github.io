## 2026-07-01 — Started the build log
Decided to keep a running log of Strategy Arena instead of writing occasional
polished posts. Realized it'd be good to have a running log that talks about
problems and methodology, not specific strategies or parameters. Will help
me learn and hopefull retain the info better!

## 2026-07-02 — Live trading, for real this time
Flipped the switch on live trading across the strategy set after months
of paper trading, backtesting and walk-forward validation. Numbers up top 
are the real combined result once there's enough history to make them 
meaningful, for now they're just hand picked values from recent runs.

## 2026-07-04 — Why walk-forward, not just a holdout
Spent a while explaining to myself (and now here) why a single out-of-sample
holdout isn't enough for anything evolutionary. It seems that genetic programming 
will happily overfit to whatever holdout you give it if you check it more than
once. Walk-forward re-splitting is slower to run but it's the only way I
trust the numbers that come out the other end.

## 2026-07-10 — Retiring the genetic programming layer
After wiring up a proper deflated-Sharpe trial log and auditing everything, I
ended up retiring the genetic programming layer completely. Too many degrees of
freedom and way too easy to fool yourself with backtests. Switched focus to
simpler, interpretable ideas on point-in-time data and replaced the old regime
logic with a jump model instead.

## 2026-08-01 — Auditing the plumbing before trusting the numbers
Did a full database and accounting audit across the backtester and the paper
book. Found a bunch of subtle bugs, including a double-counted transaction cost
calculation and small gaps between simulated fills and what the paper book
recorded. Spent the week tightening replay fidelity so backtests and live runs
actually measure the same thing.

## 2026-08-18 — Adding real order governance
Built out an order governance layer and broker integration before putting more
weight behind execution. A strategy passing a backtest shouldn't automatically
get to send orders. Everything now goes through a central planner with position
attribution, exposure limits, and an explicit approval gate before anything hits
a broker.

## 2026-09-18 — Moving off the laptop to a Linux VPS
Running scheduled jobs and market-hour checks off a MacBook gets fragile fast.
Moved the whole runtime onto a dedicated Linux VPS with isolated systemd
services, memory caps, and nightly backups. Also rebuilt the regime model to
refit strictly on a fixed calendar schedule so there's no risk of leaking future
data.

## 2026-10-18 — Order-driven reconciliation
Clean backtest return series still hide a lot compared to real fills, partial
executions, and missed opens. Wired up an order-driven reconciliation layer to
compare actual broker fills against expected targets. Putting them side by side
caught a few quiet sizing and lookahead bugs that never showed up in research
scripts.

## 2026-11-25 — Catching rebalancing edge cases before scaling up
Ran a pre-live audit using golden-parity tests across thousands of synthetic
book states. Caught a few nasty edge cases, like a strategy dropping a position
to zero and failing to emit a reduce-only exit, or a freshly zeroed sleeve
leaving orphan shares behind. Boring plumbing work, but exactly what you want to
catch before real money is on the line.

## 2026-12-02 — Trimming to a lean core and hardening live ops
Cut the active book down to a lean four-strategy core at 1x gross with zero
margin, and retired a bunch of older tracks that weren't pulling their weight.
Added a decay monitor for drawdowns and signal droughts, limit collars around
the market open, and a security pass across the VPS and kill-switch paths. New
ideas now run on zero-capital shadow tracks until they earn a spot.

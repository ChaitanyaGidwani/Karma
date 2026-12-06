# Borrower experience

The previous home page presented wallet controls, protocol metrics, signature verification and agent settings simultaneously. A visitor could see local Anvil listed on the public site even though the hosted application had no public testnet deployment. The replay also opened at the end with several equally prominent navigation options.

## Two entry paths

| User | First action | What happens next |
|---|---|---|
| Visitor on the public site | Start guided demo | Walk through the recorded healthy loan, price drop, model decision, and repayment. The direct rehearsal link still opens on the verified result for reviewers. |
| Borrower on a configured test network | Connect a test wallet | The workspace reads their actual score and position, then shows the next action. A wallet on another chain gets an explicit switch prompt. Local Anvil appears only from a loopback browser origin. |
| Returning borrower | Open the loan overview | Review the balance and collateral, repay manually, add collateral or manage protection. The score can be refreshed as needed. |

## First loan and repayment flow

1. Request a test score. The workspace checks that the score is for the connected wallet and deployment, then offers **Save score on chain**. The wallet confirms the transaction.
2. Enter the amount of collateral to deposit. The primary action advances from **Get test collateral** to **Approve collateral** to **Deposit collateral** as balances and approvals confirm.
3. Enter a borrow amount. The workspace displays the pool’s available borrowing amount and disables an amount above that limit. A confirmed loan opens its overview.
4. Open **Protection**, enter the agent address and spending limits, and choose when permission ends. Approve the budget, then enable repayment permission in a separate confirmation. A user can disable permission even after the loan is paid off.
5. Check the loan or the agent activity. A configured permission indicates an on-chain grant. Agent activity indicates decisions actually recorded by the worker.

The interface distinguishes wallet confirmation, a submitted transaction and network confirmation. Signing details and model metrics are available behind **Technical details**. Loan and permission status come from contract reads. The public demo uses the archived Anvil journal.

## Research and design decisions

- Aave groups collateral supply, borrow limits and position risk near the borrow action. Karma uses the same sequencing and presents relevant constraints within each step. [Aave Pro user guide](https://aave.com/blog/aave-pro-user-guide)
- Morpho treats collateral, debt and ongoing position monitoring as part of the borrow lifecycle. Karma routes returning users to their loan overview and keeps manual repayment reachable from it. [Morpho borrower integration guide](https://docs.morpho.org/developers/blue/get-started/)
- Nielsen Norman Group’s progressive disclosure guidance informed showing the primary action first and moving signature and model diagnostics into an optional panel. Their system-status guidance informed confirmation and recovery messages. [Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) · [Usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)

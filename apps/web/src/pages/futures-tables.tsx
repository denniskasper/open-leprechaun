import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { fetchPositionEvents, type FuturesPosition, type LivePosition } from "@/api/futures";
import { ErrorState } from "@/components/patterns/error-state";
import { Amount, Money, Price } from "@/components/patterns/figure";
import { TONE, type Tone } from "@/components/patterns/lamp";
import { Cell, DetailRow, Heading, RowHeading, Table, Timestamp } from "@/components/patterns/table";
import {
  formatEur,
  formatNumber,
  formatPercentExact,
  formatQuantity,
  formatSignedPercentExact,
} from "@/lib/format";

/** An Account by the name the Admin knows it under — null while unknown. */
export type AccountName = (accountId: number | null) => string | null;

/** How a signed figure reads: a gain, a loss, or nothing either way. */
export function toneOf(value: string | null): Tone {
  if (value === null || !/[1-9]/.test(value)) return "idle";
  return value.startsWith("-") ? "alarm" : "signal";
}

const UNSTATED = <span className="text-muted-foreground">—</span>;

/** A price as the venue states it: a plain figure, because the venue names no currency for it. */
function price(value: string | null): ReactNode {
  return value === null ? UNSTATED : <Price value={value} />;
}

function PositionTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return (
    <Table>
      <thead>
        <tr>
          <Heading>Symbol</Heading>
          {headings.map((heading) => (
            <Heading key={heading} figure>
              {heading}
            </Heading>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </Table>
  );
}

/**
 * The first cell of every position row: the control that opens what the
 * position rests on — where the ledger has it — then the symbol and what
 * tells this position from another on the same symbol.
 */
function SymbolCell({
  symbol,
  detail,
  caution,
  open,
  onToggle,
}: {
  symbol: string;
  detail: string;
  caution?: string;
  open: boolean;
  /** Absent where the ledger holds nothing to open. */
  onToggle?: () => void;
}) {
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <RowHeading>
      <div className="flex items-start gap-1.5">
        {onToggle ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} the fills and funding of ${symbol}`}
            onClick={onToggle}
            className="-mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Icon aria-hidden className="size-4" />
          </button>
        ) : (
          <span className="size-6 shrink-0" />
        )}
        <div>
          {/* One line where the frame has room. In a narrow frame the symbol
              breaks after its separators, so the pinned column takes the width
              of its longest part and leaves the rest to the figures. */}
          <p className="font-mono text-xs whitespace-nowrap @max-md:w-[13ch] @max-md:whitespace-normal">
            {symbol.split(/(?<=[-_])/).map((part, index) => (
              <Fragment key={index}>
                {index > 0 && <wbr />}
                {part}
              </Fragment>
            ))}
          </p>
          <p className="mt-1 max-w-64 text-xs text-pretty text-muted-foreground">{detail}</p>
          {caution && <p className="mt-1 max-w-64 text-xs text-pretty text-caution">{caution}</p>}
        </div>
      </div>
    </RowHeading>
  );
}

/** Live Positions, as one venue states them: every figure its own, none recomputed. */
export function LiveTable({
  positions,
  ledger,
}: {
  positions: LivePosition[];
  /** The ledger's positions, to open the one a stated position matches. */
  ledger: FuturesPosition[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const headings = [
    "Size",
    "Mark price",
    "Entry price",
    "Est. liq. price",
    "Breakeven price",
    "Floating result",
    "MMR",
    "Margin",
  ];
  return (
    <PositionTable headings={headings}>
      {positions.map((position) => {
        const key = `${position.symbol}-${position.side}`;
        const matched = ledger.find((entry) => entry.id === position.ledger_position_id);
        const unit = position.settlement_symbol;
        return (
          <Fragment key={key}>
            <tr>
              <SymbolCell
                symbol={position.symbol}
                detail={
                  position.leverage
                    ? `${position.side}, ${formatQuantity(position.leverage)}×`
                    : position.side
                }
                caution={
                  matched ? undefined : "Not in the ledger — opened before the synced history."
                }
                open={open === key}
                onToggle={matched ? () => setOpen(open === key ? null : key) : undefined}
              />
              <Cell figure>
                <Amount value={position.quantity} symbol={position.quantity_unit ?? undefined} />
                {position.notional_usd && (
                  <p className="mt-1 text-muted-foreground">
                    <Money value={position.notional_usd} currency="USD" />
                  </p>
                )}
              </Cell>
              <Cell figure>{price(position.mark_price)}</Cell>
              <Cell figure>{price(position.entry_price)}</Cell>
              <Cell figure>{price(position.liquidation_price)}</Cell>
              <Cell figure>{price(position.breakeven_price)}</Cell>
              <Cell figure className={TONE[toneOf(position.floating_result)].text}>
                {position.floating_result === null ? (
                  UNSTATED
                ) : (
                  <>
                    <Amount value={position.floating_result} symbol={unit} signed />
                    {position.floating_result_ratio && (
                      <p className="mt-1">
                        {formatSignedPercentExact(position.floating_result_ratio)}
                      </p>
                    )}
                  </>
                )}
              </Cell>
              <Cell figure>
                {position.margin_ratio ? formatPercentExact(position.margin_ratio) : UNSTATED}
              </Cell>
              <Cell figure>
                {position.margin === null ? (
                  UNSTATED
                ) : (
                  <Amount value={position.margin} symbol={unit} />
                )}
                {position.margin_mode && (
                  <p className="mt-1 font-sans text-muted-foreground">{position.margin_mode}</p>
                )}
              </Cell>
            </tr>
            {matched && open === key && (
              <DetailRow columns={headings.length + 1}>
                <Events position={matched} />
              </DetailRow>
            )}
          </Fragment>
        );
      })}
    </PositionTable>
  );
}

/** The ledger's own positions: closed ones with their close and EUR value, open ones without. */
export function LedgerTable({
  positions,
  accountName,
  closed,
}: {
  positions: FuturesPosition[];
  accountName: AccountName;
  closed: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const headings = [
    "Opened",
    ...(closed ? ["Closed"] : []),
    "Result",
    "Fees",
    "Funding",
    "Net",
    ...(closed ? ["Net in EUR"] : []),
  ];
  return (
    <PositionTable headings={headings}>
      {positions.map((position) => {
        const unit = position.settlement_symbol;
        const account = accountName(position.account_id);
        return (
          <Fragment key={position.id}>
            <tr>
              <SymbolCell
                symbol={position.symbol}
                detail={[
                  position.side,
                  ...(account ? [account] : []),
                  ...(position.origin === "manual" ? ["entered by hand"] : []),
                ].join(", ")}
                open={open === position.id}
                onToggle={() => setOpen(open === position.id ? null : position.id)}
              />
              <Cell figure>
                <Timestamp value={position.opened_at} />
              </Cell>
              {closed && (
                <Cell figure>
                  {position.closed_at && <Timestamp value={position.closed_at} />}
                </Cell>
              )}
              <Cell figure>
                <Amount value={position.realized} symbol={unit} signed />
              </Cell>
              <Cell figure>
                <Amount value={position.fees} symbol={unit} />
              </Cell>
              <Cell figure>
                <Amount value={position.funding} symbol={unit} signed />
              </Cell>
              <Cell figure className={TONE[toneOf(position.net)].text}>
                <Amount value={position.net} symbol={unit} signed />
              </Cell>
              {closed && (
                <Cell figure>
                  {position.net_eur === null ? (
                    <span className="font-sans text-caution">awaiting a rate</span>
                  ) : (
                    formatEur(position.net_eur)
                  )}
                </Cell>
              )}
            </tr>
            {open === position.id && (
              <DetailRow columns={headings.length + 1}>
                <Events position={position} />
              </DetailRow>
            )}
          </Fragment>
        );
      })}
    </PositionTable>
  );
}

/**
 * What one position rests on: every fill it was derived from, and beneath
 * them the funding attributed to it — its total first, then each payment in
 * a list that scrolls, because a long-held position collects hundreds.
 */
function Events({ position }: { position: FuturesPosition }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["futures-events", position.id],
    queryFn: () => fetchPositionEvents(position.id),
  });

  if (error) {
    return (
      <ErrorState
        title="The fills and funding could not be loaded"
        detail="The API did not answer with what this position was derived from."
        onRetry={() => void refetch()}
      />
    );
  }
  if (isPending) {
    return (
      <p role="status" className="microlabel text-muted-foreground">
        reading the fills and funding
      </p>
    );
  }

  const unit = position.settlement_symbol;
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium">
          Fills{" "}
          <span className="font-mono text-xs text-muted-foreground">
            {formatNumber(data.fills.length)}
          </span>
        </p>
        {data.fills.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            None stored — a position entered by hand rests on no fills.
          </p>
        ) : (
          <Table className="mt-1">
            <thead>
              <tr>
                <Heading>Time</Heading>
                <Heading>Side</Heading>
                {["Price", "Size", "Fee", "Result"].map((heading) => (
                  <Heading key={heading} figure>
                    {heading}
                  </Heading>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.fills.map((fill) => (
                <tr key={fill.id}>
                  <Cell data>
                    <Timestamp value={fill.occurred_at} />
                  </Cell>
                  <Cell>{fill.side}</Cell>
                  <Cell figure>{price(fill.price)}</Cell>
                  <Cell figure>
                    <Amount value={fill.size} />
                  </Cell>
                  <Cell figure>
                    <Amount value={fill.fee} symbol={unit} />
                  </Cell>
                  <Cell figure>
                    {fill.realized === null ? (
                      UNSTATED
                    ) : (
                      <Amount value={fill.realized} symbol={unit} signed />
                    )}
                  </Cell>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      <div>
        <p className="text-sm font-medium">
          Funding{" "}
          <span className="font-mono text-xs text-muted-foreground">
            {formatNumber(data.funding.length)}
          </span>
        </p>
        {data.funding.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">No payment is attributed to it.</p>
        ) : (
          <>
            <p className="mt-1 font-mono text-xs tabular-nums">
              <Amount value={position.funding} symbol={unit} signed />
              <span className="ml-2 font-sans text-muted-foreground">in total</span>
            </p>
            <div
              className="mt-2 max-h-56 overflow-y-auto border-y border-border [&_tr:last-child]:border-b-0"
              tabIndex={0}
              role="group"
              aria-label="Funding payments"
            >
              <Table>
                <tbody>
                  {data.funding.map((payment) => (
                    <tr key={payment.id}>
                      <Cell data>
                        <Timestamp value={payment.occurred_at} />
                      </Cell>
                      <Cell figure>
                        <Amount value={payment.amount} symbol={unit} signed />
                      </Cell>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

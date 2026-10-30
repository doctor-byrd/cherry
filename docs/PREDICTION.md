# LMSR Calculator

LMSR (Logarithmic Market Scoring Rule) Algorithm Calculator - An implementation of an automated market maker algorithm for prediction markets.
📖 Introduction

LMSR (Logarithmic Market Scoring Rule) is a mathematically rigorous automated market maker algorithm widely used in prediction markets. It uses a logarithmic function to determine prices and transaction costs, enabling it to:

Provide continuous liquidity
Ensure mathematical consistency of prices
Automatically adjust market depth
Control the maximum loss for the market maker

🚀 Installation

```sh
npm install @binyyds/lmsr-calculator
```

📚 Basic Usage

```js
import { LmsrCalculator, createInventoryFromNumbers } from '@binyyds/lmsr-calculator';
import { Decimal } from 'decimal.js';

// Create an LMSR calculator
const calculator = new LmsrCalculator(new Decimal(100)); // Liquidity parameter B = 100

// Create market inventory
const inventory = createInventoryFromNumbers(50, 30); // YES: 50, NO: 30

// Calculate fair prices
const prices = calculator.calculateFairPrices(inventory);
console.log(`YES Price: ${prices.priceYes.toFixed(4)}`);
console.log(`NO Price: ${prices.priceNo.toFixed(4)}`);

// Calculate purchase cost
const cost = calculator.calculatePurchaseCost(inventory, 'YES', new Decimal(10));
console.log(`Cost to buy 10 YES: ${cost.toFixed(4)}`);
```

🔧 API Documentation
LmsrCalculator

The main LMSR calculator class, providing all LMSR-related calculation functions.
Constructor

```js
constructor(liquidityParameterB: Decimal | number | string)
```

Parameter Description:

```
liquidityParameterB: Liquidity parameter B
Type: Decimal | number | string
Description: Controls the market liquidity depth. A larger value means better liquidity but higher risk for the market maker.
Recommended range: 50-500 (adjust according to market size)
Example: 100, new Decimal(250), "150.5"
```

Main Methods

calculateFairPrices(inventory)

Calculates fair prices based on the current inventory, using the core LMSR price formula.

```js
calculateFairPrices(inventory: MarketInventory): LMSRPrices
```

Input Parameters:

```
inventory: Market inventory object
Type: MarketInventory
Attributes:
yesQuantity: Net position of the YES outcome (Decimal)
noQuantity: Net position of the NO outcome (Decimal)
Example: { yesQuantity: new Decimal(50), noQuantity: new Decimal(30) }
```

Return Value:

```
Type: LMSRPrices
Attributes:
priceYes: Fair price of the YES outcome (Decimal, range 0-1)
priceNo: Fair price of the NO outcome (Decimal, range 0-1)
Mathematical guarantee: priceYes + priceNo = 1
Example: { priceYes: Decimal(0.6234), priceNo: Decimal(0.3766) }
```

```js
calculatePurchaseCost(inventory, outcome, quantity)
```
Calculates the cost required to purchase a specified quantity of shares, based on the LMSR cost function.
```js
calculatePurchaseCost(
  currentInventory: MarketInventory,
  outcome: 'YES' | 'NO',
  quantity: Decimal | number | string
): Decimal
```

Input Parameters:
```
currentInventory: Current market inventory
Type: MarketInventory
Description: Inventory status before the transaction
outcome: Type of purchase outcome
Type: 'YES' | 'NO'
Description: The market outcome to purchase
quantity: Purchase quantity
Type: Decimal | number | string
Description: The number of shares to purchase, must be > 0
Example: 10, new Decimal(25.5), "100"
```

Return Value:
```
Type: Decimal
Description: Purchase cost (total price), always ≥ 0
Calculation Formula: Cost = C(q + Δq) - C(q)
Example: Decimal(45.67) indicates a cost of 45.67 units
```

```js
calculateMarketScore(inventory)
```

Calculates the LMSR market scoring function C(q), used for internal calculations and risk assessment.

```js
calculateMarketScore(inventory: MarketInventory): Decimal
```

Input Parameters:

```
inventory: Market inventory
Type: MarketInventory
Description: The inventory status for which to calculate the score
```

Return Value:

```
Type: Decimal
Description: Market score value, representing the total cost function value in the current state
Mathematical Formula: C(q) = b * ln(e^(q_yes/b) + e^(q_no/b))
Uses: Cost calculation, risk assessment, state comparison
```

```js
generateOrderBook(inventory, config)
```

Generates a multi-level order book based on the current inventory and configuration, used for automated market making.
```js
generateOrderBook(
inventory: MarketInventory,
config: OrderGenerationConfig
): OrderBook
```

Input Parameters:

```
inventory: Current market inventory
Type: MarketInventory
Description: The base inventory used to calculate the fair price.
config: Order generation configuration
Type: OrderGenerationConfig
Attributes:
liquidityParameterB: Liquidity parameter (Decimal)
orderDepthLevels: Order depth levels (number, recommended 3-10)
orderSpreadPerLevelBps: Spread per level in basis points (number, recommended 10-100)
orderAmountPerLevel: Order quantity per level (Decimal)
maxInventoryExposure: Maximum inventory exposure (Decimal)
```

Return Value:

```
Type: OrderBook
Attributes:
bids: Array of buy orders (OrderBookLevel[])
asks: Array of sell orders (OrderBookLevel[])
OrderBookLevel structure:
price: Order price (Decimal, 0-1 range)
quantity: Order quantity (Decimal)
outcome: Order type ('YES' | 'NO')
```

```js
checkInventoryRisk(inventory, maxExposure)
```

Checks if the current inventory exceeds the risk exposure limit.

```js
checkInventoryRisk(
inventory: MarketInventory,
maxExposure: Decimal | number | string
): RiskCheckResult
```

Input Parameters:

```
inventory: The inventory to check
Type: MarketInventory
Description: Current inventory status
maxExposure: Maximum allowed exposure
Type: Decimal | number | string
Description: Risk control threshold, usually a certain percentage of the fund pool
Example: 1000, new Decimal(5000), "2500.50"
```

Return Value:

```
Type: RiskCheckResult
Attributes:
isWithinLimit: Whether it is within the limit (boolean)
currentExposure: Current exposure value (Decimal)
Calculation method: Compare |yesQuantity - noQuantity| with maxExposure
```

📊 Mathematical Principles
LMSR Formula

Market Scoring Function:

C(q) = b * ln(e^(q_yes/b) + e^(q_no/b))

Fair Price:

P(yes) = e^(q_yes/b) / (e^(q_yes/b) + e^(q_no/b))
P(no) = e^(q_no/b) / (e^(q_yes/b) + e^(q_no/b))

Purchase Cost:

Cost = C(q + Δq) - C(q)

Where:

b is the liquidity parameter
q_yes, q_no are the quantities of each outcome
Δq is the quantity purchased

🛠️ Utility Functions
Inventory Operation Functions
```js
createEmptyInventory()
```
Creates an empty market inventory object.

```js
createEmptyInventory(): MarketInventory
```
Return Value:
```
Type: MarketInventory
Content: { yesQuantity: Decimal(0), noQuantity: Decimal(0) }
Purpose: Initializes a new market or resets inventory
```

```js
createInventoryFromNumbers(yesQty, noQty)
```

Creates an inventory object from numbers.

```js
createInventoryFromNumbers(yesQuantity: number, noQuantity: number): MarketInventory
```

Input Parameters:
```
yesQuantity: Quantity of YES results (number)
noQuantity: Quantity of NO results (number)
```

Return Value:
```
Type: MarketInventory
Example: createInventoryFromNumbers(100, 50) → { yesQuantity: Decimal(100), noQuantity: Decimal(50) }
```

```js
createInventoryFromStrings(yesQty, noQty)
```
Creates an inventory object from strings, supporting high-precision decimals.

```js
createInventoryFromStrings(yesQuantity: string, noQuantity: string): MarketInventory
```

Input Parameters:

```
yesQuantity: String representing the quantity of YES results (string)
noQuantity: String representing the quantity of NO results (string)
```

Return Value:

```
Type: MarketInventory
Example: createInventoryFromStrings('100.5', '50.25') → High-precision Decimal object
```

normalizeInventory(inventory)

Standardizes the inventory object, ensuring correct types.

normalizeInventory(inventory: { yesQuantity: any, noQuantity: any }): MarketInventory

Input Parameters:

```
inventory: An object containing yesQuantity and noQuantity
```

Return Value:
```
Type: MarketInventory
Description: Converts the input to the standard Decimal type
```

```js
cloneInventory(inventory)
```

Deep clones the inventory object.

```js
cloneInventory(inventory: MarketInventory): MarketInventory
```

Input Parameters:

```
inventory: The inventory to clone (MarketInventory)
```

Return Value:
```
Type: MarketInventory
Description: A completely independent copy; modifications will not affect the original object
Price Utility Functions
```

```js
formatPrice(price, decimals)
```
Formats the price for string display.

```js
formatPrice(price: Decimal, decimals?: number): string
```

Input Parameters:
```
price: The price to format (Decimal)
decimals: Number of decimal places (number, default 4)
```

Return Value:
```
Type: string
Example: formatPrice(new Decimal(0.6789), 2) → "0.68"
```

```js
formatQuantity(quantity, decimals)
```
Formats the quantity for string display.

```js
formatQuantity(quantity: Decimal, decimals?: number): string
```

Input parameters:

```
quantity: The quantity to be formatted (Decimal)
decimals: Number of decimal places (number, default 2)
```

Return value:

```
Type: string
Example: formatQuantity(new Decimal(123.456), 1) → "123.5"
```

```js
bpsToDecimal(bps)
```
Converts basis points to a decimal.

```js
bpsToDecimal(bps: number): Decimal
```

Input parameters:
```
bps: Basis point value (number, 1 basis point = 0.01%)
```

Return value:
```
Type: Decimal
Example: bpsToDecimal(500) → Decimal(0.05) (5%)
```

```js
isValidPrice(price)
```
Validates whether the price is within a valid range.

```js
isValidPrice(price: Decimal): boolean
```

Input parameters:
```
price: The price to validate (Decimal)
```
Return value:
```
Type: boolean
Validation rule: 0 ≤ price ≤ 1
Example: isValidPrice(new Decimal(0.75)) → true
```

```js
clampPrice(price, min?, max?)
```
Clamps the price within the specified range.
```js
clampPrice(price: Decimal, min?: Decimal, max?: Decimal): Decimal
```

Input Parameters:
```
price: The price to be limited (Decimal)
min: Minimum value (Decimal, default 0)
max: Maximum value (Decimal, default 1)
```

Return Value:
```
Type: Decimal
Description: Returns the boundary value if the price is outside the range
```

```js
calculateSpread(bidPrice, askPrice)
```

Calculates the bid-ask spread.

```js
calculateSpread(bidPrice: Decimal, askPrice: Decimal): Decimal
```

Input Parameters:
```
bidPrice: Bid price (Decimal)
askPrice: Ask price (Decimal)
```

Return Value:
```
Type: Decimal
Calculation formula: askPrice - bidPrice
Example: Bid price 0.45, ask price 0.55, spread is 0.10
```

```js
generatePriceGrid(centerPrice, levels, spreadBps)
```

Generates a price grid for multi-level orders.

```js
generatePriceGrid(centerPrice: Decimal, levels: number, spreadBps: number): Decimal[]
```
Input Parameters:

```
centerPrice: Center price (Decimal)
levels: Number of grid levels (number)
spreadBps: Spread in basis points per level (number)
```

Return Value:
```
Type: Decimal[]
Description: A symmetrical array of prices around the center price
Example: Center price 0.5, 3 levels, 100 basis points → [0.48, 0.49, 0.50, 0.51, 0.52]
```

🧪 Detailed Usage Examples
Basic Price Calculation Examples

```js
import { LmsrCalculator, createInventoryFromNumbers, formatPrice } from '@binyyds/lmsr-calculator';

const calculator = new LmsrCalculator(100);

// Example 1: Balanced Market (Equal Inventory)
const balancedInventory = createInventoryFromNumbers(50, 50);
const balancedPrices = calculator.calculateFairPrices(balancedInventory);
console.log(`Balanced Market - YES: ${formatPrice(balancedPrices.priceYes)}, NO: ${formatPrice(balancedPrices.priceNo)}`);
// Output: "Balanced Market - YES: 0.5000, NO: 0.5000"

// Example 2: Market biased towards YES
const yesHeavyInventory = createInventoryFromNumbers(100, 20);
const yesHeavyPrices = calculator.calculateFairPrices(yesHeavyInventory);
console.log(`YES-heavy Market - YES: ${formatPrice(yesHeavyPrices.priceYes)}, NO: ${formatPrice(yesHeavyPrices.priceNo)}`);
// Output: "YES-heavy Market - YES: 0.8176, NO: 0.1824"

// Example 3: Empty Market (Initial State)
const emptyInventory = createInventoryFromNumbers(0, 0);
const emptyPrices = calculator.calculateFairPrices(emptyInventory);
console.log(`Empty Market - YES: ${formatPrice(emptyPrices.priceYes)}, NO: ${formatPrice(emptyPrices.priceNo)}`);
// Output: "Empty Market - YES: 0.5000, NO: 0.5000"
```

Cost Calculation Examples

```js
// Purchase cost for different quantities
const inventory = createInventoryFromNumbers(50, 30);

// Small purchase
const smallCost = calculator.calculatePurchaseCost(inventory, 'YES', 10);
console.log(`Buying 10 YES: ${formatPrice(smallCost)} units`);

// Large purchase
const largeCost = calculator.calculatePurchaseCost(inventory, 'YES', 100);
console.log(`Buying 100 YES: ${formatPrice(largeCost)} units`);

// Example of increasing marginal cost
for (let qty = 10; qty <= 50; qty += 10) {
const cost = calculator.calculatePurchaseCost(inventory, 'YES', qty);
const avgPrice = cost.div(qty);
console.log(`Purchasing ${qty} units, total cost: ${formatPrice(cost)}, average price: ${formatPrice(avgPrice)}`);
}
```

Order book generation example

```js
import { OrderGenerationConfig } from '@binyyds/lmsr-calculator';

const inventory = createInventoryFromNumbers(75, 25);
const config: OrderGenerationConfig = {
liquidityParameterB: new Decimal(100),
orderDepthLevels: 5,
orderSpreadPerLevelBps: 50,  // 0.5% spread per level
orderAmountPerLevel: new Decimal(100), // Average 100 units per level
maxInventoryExposure: new Decimal(1000)
};

const orderBook = calculator.generateOrderBook(inventory, config);

console.log('Bids - Funnel distribution:');
orderBook.bids.forEach((bid, index) => {
console.log(`  Level ${index + 1}: ${formatPrice(bid.price)} @ ${bid.quantity.toFixed(0)} ${bid.outcome}`);
});
// Example output (price accurate to 1 cent):
// Level 1: 0.74 @ 50 YES   (Closest to fair price, smallest quantity)
// Level 2: 0.73 @ 75 YES
// Level 3: 0.72 @ 100 YES  (Average quantity)
// Level 4: 0.71 @ 125 YES
// Level 5: 0.70 @ 150 YES  (Furthest from fair price, largest quantity)

console.log('Asks - Funnel distribution:');
orderBook.asks.forEach((ask, index) => {
console.log(`  Level ${index + 1}: ${formatPrice(ask.price)} @ ${ask.quantity.toFixed(0)} ${ask.outcome}`);
});

// Verifying the funnel-shaped distribution characteristics
const nearQuantity = orderBook.bids[0].quantity;  // Nearest layer
const farQuantity = orderBook.bids[4].quantity;   // Farthest layer
console.log(`Quantity ratio: Farthest layer/Nearest layer = ${farQuantity.div(nearQuantity).toFixed(1)}`); // 3.0
```

Risk Management Example

```js
// Risk check example
const riskInventory = createInventoryFromNumbers(150, 50);
const maxExposure = new Decimal(200);

const riskResult = calculator.checkInventoryRisk(riskInventory, maxExposure);
console.log(`Current exposure: ${riskResult.currentExposure.toFixed(0)}`);
console.log(`Is it safe: ${riskResult.isWithinLimit ? 'Yes' : 'No'}`);

if (!riskResult.isWithinLimit) {
console.log('⚠️ Risk exposure exceeds the limit, strategy adjustment is needed');
}
```

🚨 Edge Cases and Considerations
Input Validation

```js
// ❌ Incorrect Input
try {
const invalidInventory = createInventoryFromNumbers(-10, 20); // Negative inventory
// This will throw an error or produce unexpected results
} catch (error) {
console.error('Inventory cannot be negative');
}
```

```js
// ❌ Invalid Purchase Quantity
try {
const cost = calculator.calculatePurchaseCost(inventory, 'YES', 0); // Zero quantity
// Returns 0, but may be unreasonable in a real application
} catch (error) {
console.error('Purchase quantity must be greater than 0');
}
```

```js
// ✅ Correct Input Validation
function safePurchaseCost(inventory: MarketInventory, outcome: 'YES' | 'NO', quantity: Decimal) {
if (quantity.lte(0)) {
throw new Error('Purchase quantity must be greater than 0');
}
if (inventory.yesQuantity.lt(0) || inventory.noQuantity.lt(0)) {
throw new Error('Inventory cannot be negative');
}
return calculator.calculatePurchaseCost(inventory, outcome, quantity);
}
```

Numerical Precision Considerations

```js
// High-precision calculation example
import { Decimal } from 'decimal.js';

// Use strings to avoid floating-point precision issues
const preciseInventory = createInventoryFromStrings('100.123456789', '50.987654321');
const preciseCost = calculator.calculatePurchaseCost(preciseInventory, 'YES', new Decimal('25.5'));

console.log(`High-precision cost: ${preciseCost.toFixed(10)}`);

Handling Extreme Cases

// Extremely unbalanced market
const extremeInventory = createInventoryFromNumbers(1000, 1);
const extremePrices = calculator.calculateFairPrices(extremeInventory);

console.log(`Extreme market - YES: ${formatPrice(extremePrices.priceYes, 6)}`);
// Output a price close to 1.0

// Impact of large quantity purchases
const hugePurchase = calculator.calculatePurchaseCost(
createInventoryFromNumbers(10, 10),
'YES',
new Decimal(1000)
);
console.log(`Large purchase cost: ${hugePurchase.toFixed(2)}`);
```

Performance Optimization Suggestions

```js
// ✅ Recommended: Reuse calculator instance
const calculator = new LmsrCalculator(100);
const inventories = [/* multiple inventory states */];

// Batch price calculation
const allPrices = inventories.map(inv => calculator.calculateFairPrices(inv));

// ❌ Not recommended: Repeatedly creating instances
inventories.forEach(inv => {
const calc = new LmsrCalculator(100); // Wastes resources
const prices = calc.calculateFairPrices(inv);
});
```

⚙️ Configuration Options
OrderGenerationConfig
```js
interface OrderGenerationConfig {
liquidityParameterB: Decimal;      // Liquidity parameter
orderDepthLevels: number;          // Order depth levels
orderSpreadPerLevelBps: number;    // Spread per level (basis points)
orderAmountPerLevel: Decimal;      // Order amount per level
maxInventoryExposure: Decimal;     // Maximum inventory exposure
}
```

🎯 Use Cases

Prediction Market Market Maker: Automatically provide liquidity
Price Discovery: Calculate fair prices based on supply and demand
Risk Management: Control inventory risk exposure
Arbitrage Detection: Identify price inconsistencies
Market Analysis: Calculate implied probabilities and price elasticity

🔍 Performance Considerations

Uses decimal.js for high-precision calculations
All calculations are deterministic
Supports large number operations
Optimized memory usage

📄 License

MIT License
🤝 Contributions

Welcome to submit Issues and Pull Requests!
📚 References

Logarithmic Market Scoring Rules
Automated Market Makers
Prediction Markets: Theory and Applications

Choosing the right liquidity parameter b in LMSR is both an art and a science. It determines how quickly prices move as traders buy or sell shares. A larger b makes the market more liquid – prices change less with each trade – while a smaller b makes the market more volatile – a few trades can swing the price dramatically.

b value	Characteristics	Typical Use Case
10–100	Very volatile, prices move sharply with small trades	Low‑volume niche markets, experimental
100–500	Moderate volatility	Small prediction markets, initial testing
500–2000	Smooth, professional feel	Mainstream markets with decent volume
2000–10k	Highly liquid, prices nearly flat	High‑volume markets, like major events

A good rule of thumb is to set b to be roughly 10% to 100% of the expected total number of shares traded over the market's lifetime.

For example:

    If you expect around 10,000 shares total, a b between 1,000 and 10,000 will keep price impact reasonable.

    If you want a more active market where traders can move prices, choose a lower value.

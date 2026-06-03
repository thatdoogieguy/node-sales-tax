import SalesTax = require("../../types/sales_tax");

type SalesTaxLocation = Parameters<typeof SalesTax.getSalesTax>[1];
type SalesTaxResult = Awaited<ReturnType<typeof SalesTax.getSalesTax>>;
type SalesTaxJurisdiction = NonNullable<SalesTaxResult["jurisdiction"]>;

const location: SalesTaxLocation = {
  state: "CA",
  postalCode: "94107",
  city: "San Francisco",
};

SalesTax.hasPostalCodeSalesTax("US", "CA", "94107", "San Francisco");

SalesTax.getSalesTax("US", location).then((tax) => {
  const jurisdiction = tax.jurisdiction;

  if (jurisdiction) {
    const matchedLevel: SalesTaxJurisdiction["matchedLevel"] =
      jurisdiction.matchedLevel;

    matchedLevel.toUpperCase();
  }
});

SalesTax.getAmountWithSalesTax("US", location, 100).then((amount) => {
  amount.total.toFixed(2);
});

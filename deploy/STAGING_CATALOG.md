# Staging catalog restoration

The staging API supports all seven existing product categories. Product publication status controls public visibility; the legacy exclusion list is empty. Shared validation and storefront/admin category labels include Natural Honey, Forest Honey and Honey Comb.

Deployment order:
1. Build and deploy the staging branch.
2. In staging Supabase only, change the existing natural-honey, forest-honey and honey-comb products from archived to published. Leave variant stock unchanged.
3. Verify /health, seven catalog products, 21 variants, 420 total available units and zero reserved stock.

This change does not enable live payments or deploy the production branch.
import Cart from "../../../../models/restaurantModels/cart.js";
import formatCart from "../../../../utils/restaurantUtils/formatCart.js";
import {
    assertOwnerDomain,
    getFrontendDomainFromRequest,
} from "../../../../utils/restaurantUtils/findManageableStaff.js";
import {
    mergeCartItemLists,
    recalculateCartTotals,
} from "../../../../utils/restaurantUtils/cartLineBuilder.js";

const getCart = async (req, res) => {
    try {
        const domainCheck = assertOwnerDomain(
            req.merchant,
            getFrontendDomainFromRequest(req)
        );

        if (domainCheck.error) {
            return res.status(domainCheck.error.status).json({
                success: false,
                message: domainCheck.error.message,
            });
        }

        let cart = await Cart.findOne({
            merchantId: req.merchant._id,
            customerId: req.customer._id,
        });

        if (!cart) {
            cart = await Cart.create({
                merchantId: req.merchant._id,
                bussinessId: req.merchant.bussinessId,
                customerId: req.customer._id,
                currency: req.merchant.currency || "PKR",
                items: [],
            });
        }

        // Heal older carts that accidentally stored duplicate lines
        const collapsed = mergeCartItemLists(cart.items || [], []);
        const beforeCount = Array.isArray(cart.items) ? cart.items.length : 0;
        if (collapsed.length !== beforeCount) {
            const totals = recalculateCartTotals(collapsed);
            cart.set("items", collapsed);
            cart.itemsCount = totals.itemsCount;
            cart.subtotal = totals.subtotal;
            cart.taxTotal = totals.taxTotal;
            cart.grandTotal = totals.grandTotal;
            cart.markModified("items");
            await cart.save();
        }

        return res.status(200).json({
            success: true,
            message: "Cart fetched successfully",
            requiresLogin: false,
            cart: formatCart(cart),
        });
    } catch (error) {
        console.error("Get cart error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch cart",
        });
    }
};

export default getCart;

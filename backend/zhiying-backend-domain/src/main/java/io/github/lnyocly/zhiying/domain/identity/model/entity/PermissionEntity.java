package io.github.lnyocly.zhiying.domain.identity.model.entity;

/**
 * Read-only row of {@code sys_permission}: a single grantable permission code.
 */
public class PermissionEntity {

    private String permissionCode;
    private String name;
    private String module;
    private String description;

    public String getPermissionCode() {
        return permissionCode;
    }

    public void setPermissionCode(String permissionCode) {
        this.permissionCode = permissionCode;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getModule() {
        return module;
    }

    public void setModule(String module) {
        this.module = module;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }
}

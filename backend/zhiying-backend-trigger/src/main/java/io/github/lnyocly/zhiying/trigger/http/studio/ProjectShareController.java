package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.cases.studio.ProjectShareCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 项目分享链接（P2）：owner 开启/关闭，持链者兑换为 viewer 成员。 */
@RestController
@RequestMapping("/api/v1/projects/{projectId}/share")
public class ProjectShareController {

    private final ProjectShareCase share;

    public ProjectShareController(ProjectShareCase share) {
        this.share = share;
    }

    public record ShareResponseDTO(String token) {
    }

    /** 开启/轮换分享，返回 token（链接 = /canvas?projectId=xx&share=token）。 */
    @PostMapping
    public ShareResponseDTO enable(@PathVariable String projectId) {
        return new ShareResponseDTO(share.enable(projectId));
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void disable(@PathVariable String projectId) {
        share.disable(projectId);
    }

    public record RedeemRequestDTO(String token) {
    }

    /** 持链者兑换：成为 viewer 成员（幂等；已是更高角色不降级）。 */
    @PostMapping("/redeem")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void redeem(@PathVariable String projectId, @RequestBody RedeemRequestDTO request) {
        share.redeem(projectId, request.token());
    }
}
